import { Controller, Post, UseInterceptors, UploadedFiles, Body, UseGuards, Request, Get, Query, Res, Param, NotFoundException, BadRequestException } from '@nestjs/common';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import { SessionsService } from './sessions.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import * as fs from 'fs';
import * as path from 'path';
import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);

@Controller('sessions')
export class SessionsController {
    constructor(private sessionsService: SessionsService) { }

    @UseGuards(JwtAuthGuard)
    @Post('upload')
    @UseInterceptors(FileFieldsInterceptor([
        { name: 'file', maxCount: 1 },
        { name: 'ldx', maxCount: 1 },
    ]))
    async uploadFile(@UploadedFiles() files: { file?: Express.Multer.File[], ldx?: Express.Multer.File[] }, @Body() body, @Request() req) {

        // Validate Track and Vehicle if provided in body
        const tracksPath = path.resolve(process.cwd(), 'src/data/tracks.json');
        const carsPath = path.resolve(process.cwd(), 'src/data/cars.json');
        const autosimsPath = path.resolve(process.cwd(), 'src/data/autosims.json');

        let validTracks: string[] = [];
        let validCars: string[] = [];
        let validSimulators: string[] = [];

        if (fs.existsSync(tracksPath)) {
            const tracksData = JSON.parse(fs.readFileSync(tracksPath, 'utf8'));
            validTracks = tracksData.map((t: any) => t.name);
        }

        if (fs.existsSync(carsPath)) {
            const carsData = JSON.parse(fs.readFileSync(carsPath, 'utf8'));
            // Flatten the categories to get a simple list of cars
            validCars = Object.values(carsData).flat().map((c: any) => c.name);
        }

        if (fs.existsSync(autosimsPath)) {
            const autosimsData = JSON.parse(fs.readFileSync(autosimsPath, 'utf8'));
            validSimulators = autosimsData.map((s: any) => s.name);
        }

        if (body.track && !validTracks.includes(body.track)) {
            throw new BadRequestException(`Invalid track: ${body.track}.`);
        }

        if (body.vehicle && !validCars.includes(body.vehicle)) {
            throw new BadRequestException(`Invalid vehicle: ${body.vehicle}`);
        }

        if (body.simulator && !validSimulators.includes(body.simulator)) {
            throw new BadRequestException(`Invalid simulator: ${body.simulator}`);
        }

        const filesDir = path.resolve(process.cwd(), 'files');
        if (!fs.existsSync(filesDir)) {
            fs.mkdirSync(filesDir, { recursive: true });
        }

        const file = files.file ? files.file[0] : null;
        const ldxFile = files.ldx ? files.ldx[0] : null;

        if (!file) {
            return { message: 'No .ld file uploaded' };
        }

        // Use user ID to make unique filenames or folders if needed, for now overwrite or simple unique
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        const ldPath = path.resolve(filesDir, `source-${uniqueSuffix}.ld`);
        fs.writeFileSync(ldPath, file.buffer);

        let ldxInfo: any = null;
        if (ldxFile) {
            const ldxPath = path.resolve(filesDir, `source-${uniqueSuffix}.ldx`);
            fs.writeFileSync(ldxPath, ldxFile.buffer);

            const ldxContent = ldxFile.buffer.toString();
            const extractValue = (key: string) => {
                const match = ldxContent.match(new RegExp(`<String Id="${key}" Value="([^"]+)"`));
                return match ? match[1] : null;
            };

            const totalLaps = extractValue('Total Laps');
            const fastestTime = extractValue('Fastest Time');
            const fastestLap = extractValue('Fastest Lap');

            const beaconMatches = ldxContent.matchAll(/<Marker.*?ClassName="BCN".*?Time="([^"]+)"/g);
            const beaconTimes: number[] = [];
            for (const match of beaconMatches) {
                const timeMicro = parseFloat(match[1]);
                if (!isNaN(timeMicro)) {
                    beaconTimes.push(timeMicro / 1000000);
                }
            }

            const ldxLaps: any[] = [];
            for (let i = 0; i < beaconTimes.length - 1; i++) {
                const lapTime = beaconTimes[i + 1] - beaconTimes[i];
                ldxLaps.push({
                    lap_num: i + 1,
                    time: parseFloat(lapTime.toFixed(3))
                });
            }

            if (fastestTime && fastestLap) {
                ldxInfo = {
                    source: 'ldx',
                    totalLaps: totalLaps ? parseInt(totalLaps) : 0,
                    fastestLap: fastestLap ? parseInt(fastestLap) : null,
                    fastestTime: fastestTime, // Keep string or parse? Schema expects number usually for sorting
                    // Let's assume standard "1:54.804" format needs parsing if we want number.
                    // For now, let's keep it simple or parse it.
                    trackName: 'Unknown (from LDX)',
                    driver: 'Unknown (from LDX)',
                    vehicle: 'Unknown (from LDX)',
                    laps: ldxLaps
                };
            }
        }



        try {
            const { LdData } = require('@rflafla/motec-ld-reader');
            const ldData = LdData.fromBuffer(file.buffer);

            // Extract metadata
            const metadata = {
                driver: ldData.head.driver,
                vehicle: ldData.head.vehicleid,
                venue: ldData.head.venue,
                date: ldData.head.datetime,
                comment: ldData.head.short_comment,
                event: ldData.head.event ? ldData.head.event.name : '',
                session: ldData.head.event ? ldData.head.event.session : ''
            };

            // Merge info
            // Use LDX info if available as it has processed laps.
            // If not, we lack robust lap processing here without porting the logic.
            // For now, we rely on LDX or provide basic metadata.

            const summary = ldxInfo || {
                totalLaps: 0,
                fastestLap: null,
                fastestTime: null,
                ...metadata
            };

            const laps = ldxInfo ? ldxInfo.laps : [];

            // Parse time if string
            // If coming from LDX "1:54.804", we might want to convert to seconds.
            // If coming from Python, it is likely float seconds.

            // Finalize metadata for DB
            // If track/vehicle came from body, we already validated them.
            // If not, we take from summary, but check if they are valid? 
            // The requirement says "people can only set car from this list in session".
            // If the metadata extracts "Unknown", we might want to flag it or allow it but prefer body.

            const track = body.track || summary.venue || 'Unknown Track';
            const vehicle = body.vehicle || summary.vehicle || 'Unknown Vehicle';

            // Re-validate final track/vehicle if they came from metadata and not body?
            // "if track/vehicle came from metadata, it might not match our exact strings in JSON". 
            // For now, adhere to strict body validation if provided. 

            const date = summary.date !== 'Unknown' ? new Date(summary.date || Date.now()) : new Date();

            // Helper to parse time string "1:54.804" to seconds
            const parseTimeString = (timeStr: string | number): number => {
                if (typeof timeStr === 'number') return timeStr;
                if (!timeStr) return 0;

                // Try simple float parse first
                const floatVal = parseFloat(timeStr);
                if (!isNaN(floatVal) && timeStr.indexOf(':') === -1) return floatVal;

                // Parse mm:ss.ms or m:ss.ms
                const parts = timeStr.split(':');
                if (parts.length === 2) {
                    const minutes = parseFloat(parts[0]);
                    const seconds = parseFloat(parts[1]);
                    return (minutes * 60) + seconds;
                }
                return 0;
            };

            const parsedFastestTime = parseTimeString(summary.fastestTime);

            // Create Session Record
            const sessionPayload = {
                user: req.user.userId,
                track: track,
                vehicle: vehicle,
                simulator: body.simulator || 'Assetto Corsa Competizione',
                date: date,
                totalLaps: summary.totalLaps,
                fastestLapTime: parsedFastestTime > 0 ? parsedFastestTime : 0,
                fastestLapNum: summary.fastestLap,
                laps: laps,
                filenameLd: `source-${uniqueSuffix}.ld`,
                filenameLdx: ldxFile ? `source-${uniqueSuffix}.ldx` : null
            };

            const savedSession = await this.sessionsService.create(sessionPayload);

            return {
                message: 'Session uploaded and saved successfully',
                sessionId: savedSession._id,
                session: savedSession
            };

        } catch (e) {
            // cleanup if fail?
            return {
                message: 'Processing failed',
                error: e.message
            };
        }
    }

    @UseGuards(JwtAuthGuard)
    @Get('recent')
    async getRecentSessions(
        @Query('limit') limitArg: string,
        @Query('track') track?: string,
        @Query('vehicle') vehicle?: string,
        @Query('simulator') simulator?: string,
        @Query('userId') userId?: string
    ) {
        const limit = parseInt(limitArg) || 20;
        const filters: any = {};
        if (track) filters.track = track;
        if (vehicle) filters.vehicle = vehicle;
        if (simulator) filters.simulator = simulator;
        if (userId) filters.user = userId;

        return this.sessionsService.findRecentSessions(limit, filters);
    }

    @UseGuards(JwtAuthGuard)
    @Get('best')
    async getBestSessions(
        @Request() req,
        @Query('track') track: string,
        @Query('vehicle') vehicle?: string,
        @Query('simulator') simulator?: string
    ) {
        if (!track) {
            return { message: 'Track parameter is required' };
        }
        return this.sessionsService.findBestSessions(track, vehicle, simulator);
    }

    @Get('cars')
    getCars() {
        const carsPath = path.resolve(process.cwd(), 'src/data/cars.json');
        if (fs.existsSync(carsPath)) {
            const data = fs.readFileSync(carsPath, 'utf8');
            return JSON.parse(data);
        }
        return { message: 'Cars data not found' };
    }

    @Get('tracks')
    getTracks() {
        const tracksPath = path.resolve(process.cwd(), 'src/data/tracks.json');
        if (fs.existsSync(tracksPath)) {
            const data = fs.readFileSync(tracksPath, 'utf8');
            return JSON.parse(data);
        }
        return { message: 'Tracks data not found' };
    }

    @Get('autosims')
    getAutosims() {
        const autosimsPath = path.resolve(process.cwd(), 'src/data/autosims.json');
        if (fs.existsSync(autosimsPath)) {
            const data = fs.readFileSync(autosimsPath, 'utf8');
            return JSON.parse(data);
        }
        return { message: 'Autosims data not found' };
    }

    @UseGuards(JwtAuthGuard)
    @Get('download/:id/:type')
    async downloadFile(@Request() req, @Param('id') id: string, @Param('type') type: string, @Res() res) {
        const session = await this.sessionsService.findOne(id);
        if (!session) {
            throw new NotFoundException('Session not found');
        }

        // Check local files dir
        const filesDir = path.resolve(process.cwd(), 'files');
        let filename: string | null = null;

        if (type === 'ld') filename = session.filenameLd;
        else if (type === 'ldx') filename = session.filenameLdx;

        if (!filename) {
            throw new NotFoundException('File not found for this session');
        }

        const filePath = path.resolve(filesDir, filename);
        if (!fs.existsSync(filePath)) {
            throw new NotFoundException('File on disk not found');
        }

        return res.download(filePath);
    }
}
