import {
  Controller,
  DynamicModule,
  Get,
  Inject,
  Injectable,
  Module,
  OnApplicationShutdown,
  Provider,
  ServiceUnavailableException,
} from "@nestjs/common";
import { PostgresScanStore } from "@desarrolloseguro/persistence";
import { PostgresPrivateReviewReader } from "@desarrolloseguro/persistence/private-review-reader";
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
import {
  PUBLIC_AUDIT_V2_PRIVATE_REVIEW_READER,
  PUBLIC_AUDIT_V2_REPORT_READER,
  type PublicAuditV2PrivateReviewReader,
  type PublicAuditV2ReportReader,
} from "./public-audit-read-v2/public-audit-v2-read.tokens.js";
import { PublicAuditV2PrivateReviewController } from "./public-audit-read-v2/public-audit-v2-private-review.controller.js";
import { PublicAuditV2PrivateReviewService } from "./public-audit-read-v2/public-audit-v2-private-review.service.js";
import { PostgresPublicAuditV2ReportReader } from "./public-audit-read-v2/public-audit-v2-postgres-reader.js";
import {
  resolvePublicAuditV2PrivateReviewEnabled,
  resolvePublicAuditV2ReadEnabled,
} from "./public-audit-read-v2/public-audit-v2-read-config.js";
import { PublicAuditV2AdmissionController } from "./public-audit-admission-v2/public-audit-v2-admission.controller.js";
import { PublicAuditV2PendingQuota } from "./public-audit-admission-v2/public-audit-v2-pending-quota.js";
import { PublicAuditV2AdmissionService } from "./public-audit-admission-v2/public-audit-v2-admission.service.js";
import { resolvePublicAuditV2AdmissionEnabled } from "./public-audit-admission-v2/public-audit-v2-admission-config.js";
import {
  PUBLIC_AUDIT_V2_JOB_READER,
  PUBLIC_AUDIT_V2_REQUEST_QUEUE,
} from "./public-audit-admission-v2/public-audit-v2-admission.tokens.js";
import {
  PostgresPublicAuditV2JobReader,
  PostgresPublicAuditV2RequestQueue,
} from "./public-audit-admission-v2/public-audit-v2-postgres-admission.js";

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
    const readEnabled = resolvePublicAuditV2ReadEnabled(environment);
    const privateReviewEnabled = resolvePublicAuditV2PrivateReviewEnabled(environment);
    const admissionEnabled = resolvePublicAuditV2AdmissionEnabled(environment);
    const controllers: NonNullable<DynamicModule["controllers"]> = [];
    const providers: NonNullable<DynamicModule["providers"]> = [];
    if (readEnabled) {
      controllers.push(PublicAuditV2ReadController);
      providers.push(...publicAuditV2ReadProviders());
    }
    if (readEnabled && privateReviewEnabled) {
      controllers.push(PublicAuditV2PrivateReviewController);
      providers.push(...publicAuditV2PrivateReviewProviders());
    }
    if (admissionEnabled) {
      controllers.push(PublicAuditV2AdmissionController);
      providers.push(...publicAuditV2AdmissionProviders());
    }
    if (controllers.length === 0) return { module: DevelopmentSecurityApiModule };
    return { module: DevelopmentSecurityApiModule, controllers, providers };
  }
}

function publicAuditV2ReadProviders(): Provider[] {
  return [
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
  ];
}

function publicAuditV2PrivateReviewProviders(): Provider[] {
  return [
    {
      provide: PUBLIC_AUDIT_V2_PRIVATE_REVIEW_READER,
      inject: [DevelopmentSecurityDatabase],
      useFactory: (database: DevelopmentSecurityDatabase) =>
        new PostgresPrivateReviewReader(database.pool),
    },
    {
      provide: PublicAuditV2PrivateReviewService,
      inject: [PUBLIC_AUDIT_V2_REPORT_READER, PUBLIC_AUDIT_V2_PRIVATE_REVIEW_READER],
      useFactory: (reports: PublicAuditV2ReportReader, summaries: PublicAuditV2PrivateReviewReader) =>
        new PublicAuditV2PrivateReviewService(reports, summaries),
    },
  ];
}

function publicAuditV2AdmissionProviders(): Provider[] {
  return [
    {
      provide: PUBLIC_AUDIT_V2_REQUEST_QUEUE,
      inject: [DevelopmentSecurityDatabase],
      useFactory: (database: DevelopmentSecurityDatabase) =>
        new PostgresPublicAuditV2RequestQueue(database.pool),
    },
    {
      provide: PUBLIC_AUDIT_V2_JOB_READER,
      inject: [DevelopmentSecurityDatabase],
      useFactory: (database: DevelopmentSecurityDatabase) =>
        new PostgresPublicAuditV2JobReader(database.pool),
    },
    PublicAuditV2AdmissionService,
    PublicAuditV2PendingQuota,
  ];
}
