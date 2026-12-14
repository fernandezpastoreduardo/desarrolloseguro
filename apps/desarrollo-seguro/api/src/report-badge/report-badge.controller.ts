import { Body, Controller, Header, Headers, HttpCode, HttpStatus, Inject, Post } from "@nestjs/common";
import { ReportBadgeService } from "./report-badge.service.js";
import {
  readBearerToken,
  readIssueBody,
  readRevokeBody,
  readVerifyBody,
} from "./report-badge-request-policy.js";

@Controller("badges")
export class ReportBadgeController {
  constructor(@Inject(ReportBadgeService) private readonly badges: ReportBadgeService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Header("Cache-Control", "no-store")
  issue(@Headers("authorization") authorization: string | undefined, @Body() body: unknown) {
    const input = readIssueBody(body);
    return this.badges.issue(readBearerToken(authorization), input.hostname, input.reportId);
  }

  @Post("verify")
  @HttpCode(HttpStatus.OK)
  @Header("Cache-Control", "no-store")
  verify(@Body() body: unknown, @Headers("origin") origin: string | undefined, @Headers("sec-fetch-site") fetchSite: string | undefined) {
    const input = readVerifyBody(body);
    return this.badges.verify(input.token, input.hostname, input.reportId, origin, fetchSite);
  }

  @Post("revocation")
  @HttpCode(HttpStatus.OK)
  @Header("Cache-Control", "no-store")
  revoke(@Headers("authorization") authorization: string | undefined, @Body() body: unknown) {
    const input = readRevokeBody(body);
    return this.badges.revoke(readBearerToken(authorization), input.token, input.hostname, input.reportId);
  }
}
