import { Injectable, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { PassportStrategy } from "@nestjs/passport";
import { InjectRepository } from "@nestjs/typeorm";
import { ExtractJwt, Strategy } from "passport-jwt";
import { Repository } from "typeorm";
import { JwtAccessPayload } from "./auth.types";
import { AppUserEntity } from "./entities/app-user.entity";

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    config: ConfigService,
    @InjectRepository(AppUserEntity)
    private readonly appUserRepo: Repository<AppUserEntity>,
  ) {
    const secret = config.get<string>("JWT_SECRET") || "dev-access-secret-change-me";

    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: secret
    });
  }

  async validate(payload: JwtAccessPayload & { sub: number | string }) {
    const userId = Number(payload?.sub);
    // A token stays valid for minutes after its account is deleted, and must not store anything new for it.
    if (
      !payload || payload.type !== "access" || !Number.isFinite(userId) || userId <= 0 ||
      !(await this.appUserRepo.existsBy({ id: userId, delFlag: false }))
    ) {
      throw new UnauthorizedException(
        {
          errorKey: "auth.errors.invalidAccessToken",
          message: "Invalid access token"
        }
      );
    }

    return {
      userId,
      email: payload.email
    };
  }
}
