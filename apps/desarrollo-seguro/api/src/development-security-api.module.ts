import {
  Controller,
  DynamicModule,
  Get,
  Inject,
  Injectable,
  Module,
  OnApplicationShutdown,
  ServiceUnavailableException,
} from "@nestjs/common";
import { PostgresScanStore } from "@desarrolloseguro/persistence";
import { Pool } from "pg";
import { PublicScanController } from "./public-scan/public-scan.controller.js";
import { PublicScanService } from "./public-scan/public-scan.service.js";
import { PublicScanRateLimitGuard } from "./public-scan/public-scan-rate-limit.js";
import { PublicScanRateLimiter } from "./public-scan/public-scan-rate-limiter.js";
import { resolveDevelopmentSecurityDatabasePoolConfig } from "./database-pool-config.js";
import { ReportBadgeController } from "./report-badge/report-badge.controller.js";
import { ReportBadgeService } from "./report-badge/report-badge.service.js";
import { PublicAuditV2ReadController } from "./public-audit-read-v2/public-audit-v2-read.controller.js";
import { PublicAuditV2ReadService } from "./public-audit-read-v2/public-audit-v2-read.service.js";
import { PUBLIC_AUDIT_V2_REPORT_READER } from "./public-audit-read-v2/public-audit-v2-read.tokens.js";
import { PostgresPublicAuditV2ReportReader } from "./public-audit-read-v2/public-audit-v2-postgres-reader.js";
import { resolvePublicAuditV2ReadEnabled } from "./public-audit-read-v2/public-audit-v2-read-config.js";

@Injectable()
export class DevelopmentSecurityDatabase implements OnApplicationShutdown {
  readonly pool: Pool;
  readonly scanStore: PostgresScanStore;

  constructor() {
    this.pool = new Pool(resolveDevelopmentSecurityDatabasePoolConfig(process.env));
    this.scanStore = new PostgresScanStore(this.pool);
  }

  async onApplicationShutdown(): Promise<void> {
    await this.scanStore.close();
  }
}

@Injectable()
export class DevelopmentSecurityHealthService {
  constructor(
    @Inject(DevelopmentSecurityDatabase)
    private readonly database: {
      scanStore: Pick<PostgresScanStore, "healthCheck">;
    },
  ) {}

  async isStorageAvailable(): Promise<boolean> {
    return this.database.scanStore.healthCheck();
  }
}

@Controller("health")
export class DevelopmentSecurityHealthController {
  constructor(private readonly health: DevelopmentSecurityHealthService) {}

  @Get()
  async getHealth(): Promise<{ status: "ok" }> {
    if (!(await this.health.isStorageAvailable())) {
      throw new ServiceUnavailableException("development_security_unavailable");
    }
    return { status: "ok" };
  }
}

@Module({
  controllers: [DevelopmentSecurityHealthController, PublicScanController, ReportBadgeController],
  providers: [
    DevelopmentSecurityDatabase,
    DevelopmentSecurityHealthService,
    PublicScanRateLimiter,
    PublicScanRateLimitGuard,
    {
      provide: PublicScanService,
      inject: [DevelopmentSecurityDatabase],
      useFactory: (database: DevelopmentSecurityDatabase) =>
        new PublicScanService(database),
    },
    {
      provide: ReportBadgeService,
      inject: [DevelopmentSecurityDatabase],
      useFactory: (database: DevelopmentSecurityDatabase) =>
        new ReportBadgeService({
          resolveCanonicalHostname: (hostname) => database.scanStore.resolveCanonicalHostname(hostname),
          issue: (record) => database.scanStore.issueReportBadge(record),
          verify: (input) => database.scanStore.verifyReportBadge(input),
          revoke: (input) => database.scanStore.revokeReportBadge(input),
        }),
    },
  ],
})
export class DevelopmentSecurityApiModule {
  static register(environment: NodeJS.ProcessEnv): DynamicModule {
    if (!resolvePublicAuditV2ReadEnabled(environment)) {
      return { module: DevelopmentSecurityApiModule };
    }

    return {
      module: DevelopmentSecurityApiModule,
      controllers: [PublicAuditV2ReadController],
      providers: [
        {
          provide: PUBLIC_AUDIT_V2_REPORT_READER,
          inject: [DevelopmentSecurityDatabase],
          useFactory: (database: DevelopmentSecurityDatabase) =>
            new PostgresPublicAuditV2ReportReader(database.pool),
        },
        {
          provide: PublicAuditV2ReadService,
          inject: [PUBLIC_AUDIT_V2_REPORT_READER],
          useFactory: (reader: PostgresPublicAuditV2ReportReader) =>
            new PublicAuditV2ReadService(reader),
        },
      ],
    };
  }
}
