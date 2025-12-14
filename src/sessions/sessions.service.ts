import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Session, SessionDocument } from '../schemas/session.schema';

@Injectable()
export class SessionsService {
    constructor(@InjectModel(Session.name) private sessionModel: Model<SessionDocument>) { }

    async create(createSessionDto: any): Promise<SessionDocument> {
        const createdSession = new this.sessionModel(createSessionDto);
        return createdSession.save();
    }

    async findAllByUser(userId: string): Promise<SessionDocument[]> {
        return this.sessionModel.find({ user: userId } as any).sort({ date: -1 }).exec();
    }

    async findBestSessions(track: string, vehicle?: string, simulator?: string): Promise<SessionDocument[]> {
        const query: any = { track, fastestLapTime: { $gt: 0 } };
        if (vehicle) query.vehicle = vehicle;
        if (simulator) query.simulator = simulator;

        return this.sessionModel.find(query)
            .populate('user', 'email nickname age country')
            .sort({ fastestLapTime: 1 })
            .limit(50)
            .exec();
    }

    async findRecentSessions(limit: number = 20, filters: any = {}): Promise<SessionDocument[]> {
        return this.sessionModel.find(filters)
            .populate('user', 'email nickname age country') // Populate extra profile info
            .sort({ date: -1 })
            .limit(limit)
            .exec();
    }

    async findOne(id: string): Promise<SessionDocument | null> {
        return this.sessionModel.findById(id).exec();
    }
}
