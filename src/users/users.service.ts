import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { User, UserDocument } from '../schemas/user.schema';

@Injectable()
export class UsersService {
    constructor(@InjectModel(User.name) private userModel: Model<UserDocument>) { }

    async findOne(email: string): Promise<UserDocument | null> {
        return this.userModel.findOne({ email }).exec();
    }

    async create(email: string, passwordHash: string, nickname?: string, age?: number, country?: string): Promise<UserDocument> {
        const newUser = new this.userModel({ email, passwordHash, nickname, age, country });
        return newUser.save();
    }
}
