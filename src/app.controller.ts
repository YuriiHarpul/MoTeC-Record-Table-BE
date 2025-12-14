import { Controller, Get, Post, UploadedFile, UseInterceptors, UploadedFiles } from '@nestjs/common';
import { FileInterceptor, FileFieldsInterceptor } from '@nestjs/platform-express';
import { AppService } from './app.service';
import * as fs from 'fs';
import * as path from 'path';
import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) { }

  @Get()
  getHello(): string {
    return this.appService.getHello();
  }

  @Post('upload')
  @UseInterceptors(FileFieldsInterceptor([
    { name: 'file', maxCount: 1 },
    { name: 'ldx', maxCount: 1 },
  ]))
  async uploadFile(@UploadedFiles() files: { file?: Express.Multer.File[], ldx?: Express.Multer.File[] }) {
    const filesDir = path.resolve(process.cwd(), 'files');
    if (!fs.existsSync(filesDir)) {
      fs.mkdirSync(filesDir, { recursive: true });
    }

    const file = files.file ? files.file[0] : null;
    const ldxFile = files.ldx ? files.ldx[0] : null;

    if (!file) {
      return { message: 'No .ld file uploaded' };
    }

    const ldPath = path.resolve(filesDir, 'source.ld');
    fs.writeFileSync(ldPath, file.buffer);

    let ldxInfo: any = null;
    if (ldxFile) {
      const ldxPath = path.resolve(filesDir, 'source.ldx');
      fs.writeFileSync(ldxPath, ldxFile.buffer);

      // Simple XML parsing of the LDX file
      const ldxContent = ldxFile.buffer.toString();

      // Helper to extract value by key
      const extractValue = (key: string) => {
        const match = ldxContent.match(new RegExp(`<String Id="${key}" Value="([^"]+)"`));
        return match ? match[1] : null;
      };

      const totalLaps = extractValue('Total Laps');
      const fastestTime = extractValue('Fastest Time');
      const fastestLap = extractValue('Fastest Lap');

      // Extract Beacons
      const beaconMatches = ldxContent.matchAll(/<Marker.*?ClassName="BCN".*?Time="([^"]+)"/g);
      const beaconTimes: number[] = [];
      for (const match of beaconMatches) {
        // Convert microsecond string to seconds
        const timeMicro = parseFloat(match[1]);
        if (!isNaN(timeMicro)) {
          beaconTimes.push(timeMicro / 1000000);
        }
      }

      const ldxLaps: any[] = [];
      // Calculate lap durations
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
          totalLaps: totalLaps,
          fastestLap: fastestLap,
          fastestTime: fastestTime,
          trackName: 'Unknown (from LDX)',
          driver: 'Unknown (from LDX)',
          vehicle: 'Unknown (from LDX)',
          laps: ldxLaps
        };
      }
    }

    // If we have LDX info, we might just return it and skip the heavy python conversion if that's what the user wants.
    // However, the python script also extracts Driver/Vehicle/Venue from the LD header which is NOT in the LDX usually.
    // So we should probably still run a "light" python pass to get the header info, OR just return what we have.

    // Let's run a modified python script argument to just get metadata if we already have lap info?
    // User said: "сам .csv нам нахуй не потрібен хіба якщо з нього легше інфу тянути"
    // Meaning: CSV is not needed unless it helps. 

    // We will update the python script to output JSON metadata instead of CSV if requested.
    // For now, let's just return the info we have.

    const scriptPath = path.resolve(process.cwd(), 'src/convert_motec.py');
    try {
      const { stdout, stderr } = await execAsync(`python3 "${scriptPath}" "${ldPath}" "metadata_only"`);
      console.log("Python output:", stdout);

      let pythonMeta = {};
      try {
        pythonMeta = JSON.parse(stdout);
      } catch (e) {
        console.error("Failed to parse python JSON output", stdout);
      }

      return {
        message: 'Data extracted successfully',
        summary: ldxInfo || {
          totalLaps: pythonMeta['laps_info'] ? pythonMeta['laps_info'].length : 0,
          fastestLap: pythonMeta['fastest_lap'] ? pythonMeta['fastest_lap']['lap_num'] : null,
          fastestTime: pythonMeta['fastest_lap'] ? pythonMeta['fastest_lap']['time'] : null,
          ...pythonMeta['metadata']
        },
        laps: pythonMeta['laps_info'] || [],
        metadata: pythonMeta['metadata'] || {},
        ldx_source: !!ldxInfo
      };

    } catch (e) {
      return {
        message: 'Processing failed',
        error: e.message
      };
    }
  }
}
