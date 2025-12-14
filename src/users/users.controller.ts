import { Controller, Get, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { UsersService } from './users.service';

@Controller('users')
export class UsersController {
    constructor(private usersService: UsersService) { }

    @UseGuards(JwtAuthGuard)
    @Get('profile')
    async getProfile(@Request() req) {
        const fullUser = await this.usersService.findOne(req.user.email);

        if (fullUser) {
            const { passwordHash, ...result } = fullUser.toObject();
            return result;
        }
        return req.user;
    }
}
