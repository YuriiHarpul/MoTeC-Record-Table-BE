import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema } from 'mongoose';
import { User } from './user.schema';

export type SessionDocument = Session & Document;

@Schema()
export class Session {
    @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', required: true })
    user: User;

    @Prop({ required: true })
    track: string;

    @Prop({ required: true })
    vehicle: string;

    @Prop({ required: true, default: 'Assetto Corsa Competizione' })
    simulator: string;

    @Prop({ required: true })
    date: Date;

    @Prop()
    totalLaps: number;

    @Prop()
    fastestLapTime: number;

    @Prop()
    fastestLapNum: number;

    @Prop({ type: [Object] })
    laps: any[]; // Store the detailed lap info array

    @Prop()
    filenameLd: string;

    @Prop()
    filenameLdx: string;
}

export const SessionSchema = SchemaFactory.createForClass(Session);
