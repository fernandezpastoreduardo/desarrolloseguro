import {
  Controller,
  type DynamicModule,
  Get,
  Inject,
  Injectable,
  Module,
  OnApplicationShutdown,
  ServiceUnavailableException,
} from "@nestjs/common";
import { PostgresScanStore } from "@desarrolloseguro/persistence";
import { PostgresPublicAuditJobStore } from "@desarrolloseguro/persistence/public-audit-jobs";
import { PostgresPublicAuditReportStore } from "@desarrolloseguro/persistence/public-audit-reports";
import { Pool } from "pg";
import { PublicScanController } from "./public-scan/public-scan.controller.js";
import { PublicScanService } from "./public-scan/public-scan.service.js";
import { PublicScanRateLimitGuard } from "./public-scan/public-scan-rate-limit.js";
import { PublicScanRateLimiter } from "./public-scan/public-scan-rate-limiter.js";
import { resolveDevelopmentSecurityDatabasePoolConfig } from "./database-pool-config.js";
import { ReportBadgeController } from "./report-badge/report-badge.controller.js";
import { ReportBadgeService } from "./report-badge/report-badge.service.js";
import { PublicAuditController } from "./public-audit/public-audit.controller.js";
import { PublicAuditService } from "./public-audit/public-audit.service.js";
import {
  PUBLIC_AUDIT_JOB_READER,
  PUBLIC_AUDIT_CAUSAL_RULE_CATALOG,
  PUBLIC_AUDIT_REPORT_READER,
  PUBLIC_AUDIT_REQUEST_QUEUE,
  PUBLIC_AUDIT_TARGET_VALIDATOR,
} from "./public-audit/public-audit.tokens.js";
import { UnconfiguredPublicAuditCausalRuleCatalog } from "./public-audit/public-audit-causal-rule-catalog.js";
import {
  PostgresPublicAuditJobReaderAdapter,
  PostgresPublicAuditReportReaderAdapter,
  PostgresPublicAuditRequestQueueAdapter,
  PublicAuditTargetUrlValidator,
} from "./public-audit/public-audit-postgres-adapters.js";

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
  static register(environment: NodeJS.ProcessEnv = process.env): DynamicModule {
    const enabled = resolvePublicAuditV1Enabled(environment);
    if (!enabled) return { module: DevelopmentSecurityApiModule };

    return {
      module: DevelopmentSecurityApiModule,
      controllers: [PublicAuditController],
      providers: [
        { provide: PUBLIC_AUDIT_CAUSAL_RULE_CATALOG, useClass: UnconfiguredPublicAuditCausalRuleCatalog },
        {
          provide: PUBLIC_AUDIT_REQUEST_QUEUE,
          inject: [DevelopmentSecurityDatabase],
          useFactory: (database: DevelopmentSecurityDatabase) =>
            new PostgresPublicAuditRequestQueueAdapter(database.pool),
        },
        {
          provide: PUBLIC_AUDIT_JOB_READER,
          inject: [DevelopmentSecurityDatabase],
          useFactory: (database: DevelopmentSecurityDatabase) =>
            new PostgresPublicAuditJobReaderAdapter(new PostgresPublicAuditJobStore(database.pool)),
        },
        {
          provide: PUBLIC_AUDIT_REPORT_READER,
          inject: [DevelopmentSecurityDatabase],
          useFactory: (database: DevelopmentSecurityDatabase) =>
            new PostgresPublicAuditReportReaderAdapter(new PostgresPublicAuditReportStore(database.pool)),
        },
        { provide: PUBLIC_AUDIT_TARGET_VALIDATOR, useClass: PublicAuditTargetUrlValidator },
        {
          provide: PublicAuditService,
          inject: [PUBLIC_AUDIT_REQUEST_QUEUE, PUBLIC_AUDIT_JOB_READER, PUBLIC_AUDIT_REPORT_READER, PUBLIC_AUDIT_TARGET_VALIDATOR, PUBLIC_AUDIT_CAUSAL_RULE_CATALOG],
          useFactory: (
            queue: ConstructorParameters<typeof PublicAuditService>[0],
            jobs: ConstructorParameters<typeof PublicAuditService>[1],
            reports: ConstructorParameters<typeof PublicAuditService>[2],
            targets: ConstructorParameters<typeof PublicAuditService>[3],
            causalRules: ConstructorParameters<typeof PublicAuditService>[4],
          ) => new PublicAuditService(queue, jobs, reports, targets, causalRules),
        },
      ],
    };
  }
}

export function resolvePublicAuditV1Enabled(environment: NodeJS.ProcessEnv): boolean {
  const value = environment.DS_PUBLIC_AUDIT_V1_ENABLED;
  if (value === undefined || value === "false") return false;
  if (value === "true") return true;
  throw new Error("public_audit_configuration_invalid");
}
