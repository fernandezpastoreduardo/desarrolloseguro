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
import { PostgresPublicAuditV2RectificationReader } from "./public-audit-read-v2/public-audit-v2-postgres-rectification-reader.js";
import { resolvePublicAuditV2RectificationNoticeEnabled } from "./public-audit-read-v2/public-audit-v2-rectification-config.js";
import { PublicAuditV2AdmissionController } from "./public-audit-admission-v2/public-audit-v2-admission.controller.js";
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
import { PublicReviewRequestAvailabilityController } from "./public-review-request/public-review-request-availability.controller.js";
import { PublicReviewRequestController } from "./public-review-request/public-review-request.controller.js";
import { PublicReviewRequestRateLimitGuard } from "./public-review-request/public-review-request-rate-limit.guard.js";
import { PublicReviewRequestRateLimiter } from "./public-review-request/public-review-request-rate-limiter.js";
import {
  PUBLIC_REVIEW_REQUEST_ENABLED,
  resolvePublicReviewRequestEnabled,
} from "./public-review-request/public-review-request-config.js";
import { PublicReviewRequestService } from "./public-review-request/public-review-request.service.js";
import { PostgresReviewRequestStore } from "./public-review-request/public-review-request.postgres.js";
import { resolveReviewMailConfig } from "./review-mail/review-mail-config.js";
import { createReviewMailDispatcher } from "./review-mail/review-mail-dispatcher-factory.js";
import { ReviewMailDispatcher } from "./review-mail/review-mail-dispatcher.js";
import { ReviewMailScheduler } from "./review-mail/review-mail-scheduler.js";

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
    const admissionEnabled = resolvePublicAuditV2AdmissionEnabled(environment);
    const rectificationNoticeEnabled = resolvePublicAuditV2RectificationNoticeEnabled(environment);
    const reviewRequestEnabled = resolvePublicReviewRequestEnabled(environment);
    const controllers: NonNullable<DynamicModule["controllers"]> = [];
    const providers: NonNullable<DynamicModule["providers"]> = [];
    if (readEnabled) {
      controllers.push(PublicAuditV2ReadController);
      providers.push(...publicAuditV2ReadProviders(rectificationNoticeEnabled));
    }
    if (admissionEnabled) {
      controllers.push(PublicAuditV2AdmissionController);
      providers.push(...publicAuditV2AdmissionProviders());
    }
    controllers.push(PublicReviewRequestController, PublicReviewRequestAvailabilityController);
    providers.push(...publicReviewRequestProviders(environment, reviewRequestEnabled));
    if (controllers.length === 0) return { module: DevelopmentSecurityApiModule };
    return { module: DevelopmentSecurityApiModule, controllers, providers };
  }
}

function publicAuditV2ReadProviders(rectificationNoticeEnabled: boolean): Provider[] {
  return [
    {
      provide: PUBLIC_AUDIT_V2_REPORT_READER,
      inject: [DevelopmentSecurityDatabase],
      useFactory: (database: DevelopmentSecurityDatabase) =>
        new PostgresPublicAuditV2ReportReader(database.pool),
    },
    {
      provide: PublicAuditV2ReadService,
      inject: [PUBLIC_AUDIT_V2_REPORT_READER, DevelopmentSecurityDatabase],
      useFactory: (reader: PostgresPublicAuditV2ReportReader, database: DevelopmentSecurityDatabase) =>
        new PublicAuditV2ReadService(
          reader,
          rectificationNoticeEnabled ? new PostgresPublicAuditV2RectificationReader(database.pool) : null,
        ),
    },
  ];
}

/**
 * Solicitud de revisión (bandera apagada por defecto). Con la bandera apagada solo hay flag, límite y servicio nulo:
 * no hay almacén, cola ni configuración SMTP (no se exigen secretos ni arranca el planificador de correo).
 * Con la bandera encendida, la configuración SMTP se resuelve al arrancar: si falta o es inválida, el proceso no
 * arranca y el error nombra solo la variable.
 */
function publicReviewRequestProviders(environment: NodeJS.ProcessEnv, enabled: boolean): Provider[] {
  const shared: Provider[] = [
    { provide: PUBLIC_REVIEW_REQUEST_ENABLED, useValue: enabled },
    PublicReviewRequestRateLimiter,
    PublicReviewRequestRateLimitGuard,
  ];
  if (!enabled) return [...shared, { provide: PublicReviewRequestService, useValue: null }];
  return [
    ...shared,
    {
      provide: PostgresReviewRequestStore,
      inject: [DevelopmentSecurityDatabase],
      useFactory: (database: DevelopmentSecurityDatabase) => new PostgresReviewRequestStore(database.pool),
    },
    {
      provide: ReviewMailDispatcher,
      inject: [PostgresReviewRequestStore],
      useFactory: async (store: PostgresReviewRequestStore) =>
        createReviewMailDispatcher(await resolveReviewMailConfig(environment), store),
    },
    {
      provide: ReviewMailScheduler,
      inject: [ReviewMailDispatcher],
      useFactory: (dispatcher: ReviewMailDispatcher) => new ReviewMailScheduler(dispatcher),
    },
    {
      provide: PublicReviewRequestService,
      inject: [PostgresReviewRequestStore, ReviewMailScheduler],
      useFactory: (store: PostgresReviewRequestStore, scheduler: ReviewMailScheduler) =>
        new PublicReviewRequestService(store, scheduler),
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
  ];
}
