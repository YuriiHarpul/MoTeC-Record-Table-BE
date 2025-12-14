import { Injectable, ConflictException, UnauthorizedException } from '@nestjs/common';
import { UsersService } from '../users/users.service';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';

@Injectable()
export class AuthService {
    constructor(
        private usersService: UsersService,
        private jwtService: JwtService,
    ) { }

    async validateUser(email: string, pass: string): Promise<any> {
        const user = await this.usersService.findOne(email);
        if (user && (await bcrypt.compare(pass, user.passwordHash))) {
            const { passwordHash, ...result } = user.toObject();
            return result;
        }
        return null;
    }

    async login(user: any) {
        const payload = { email: user.email, sub: user._id };
        return {
            access_token: this.jwtService.sign(payload),
        };
    }

    async register(email: string, pass: string, nickname?: string, age?: number, country?: string) {
        const existing = await this.usersService.findOne(email);
        if (existing) {
            throw new ConflictException('User already exists');
        }
        const hash = await bcrypt.hash(pass, 10);
        const user = await this.usersService.create(email, hash, nickname, age, country);
        return this.login(user);
    }
}
