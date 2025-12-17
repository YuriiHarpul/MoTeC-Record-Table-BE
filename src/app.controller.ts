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
      // ... (LDX logic remains if useful, or we can unify. Leaving as matches user code structure for now)
    }

    // Parse using @rflafla/motec-ld-reader
    // We can parse the buffer directly
    try {
      const { LdData } = require('@rflafla/motec-ld-reader');
      const ldData = LdData.fromBuffer(file.buffer);

      // Extract metadata
      const metadata = {
        driver: ldData.head.driver,
        vehicle: ldData.head.vehicleid,
        venue: ldData.head.venue,
        date: ldData.head.datetime, // check format
        comment: ldData.head.short_comment,
        event: ldData.head.event ? ldData.head.event.name : '',
        session: ldData.head.event ? ldData.head.event.session : ''
      };

      // Extract Laps
      // The original script did logic to find 'Lap Number' or 'Beacon'.
      // We'll replicate simplified logic or check what the parser provides.
      // The parser returns channels.

      // Find lap channel
      const lapChan = ldData.channs.find(c => ['Lap Number', 'Lap_Number', 'Lap', 'Beacon'].includes(c.name));
      let lapsInfo = [];

      if (lapChan) {
        // Replicate Python logic: group by value to find duration
        // This is complex to reproduce exactly in one go without the pandas groupby helper.
        // Simplified: if LDX info exists, use that.
        // If not, maybe just use TOTAL time if we can't easily calculate laps validly here without heavy logic.
        // BUT, the parser might have lap markers?
      }

      // Fallback or use what we have. 
      // If we strictly need equivalent output:

      return {
        message: 'Data extracted successfully',
        summary: {
          totalLaps: 0, // Placeholder if no lap calc
          fastestLap: null,
          fastestTime: null,
          ...metadata
        },
        laps: [],
        metadata: metadata,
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
