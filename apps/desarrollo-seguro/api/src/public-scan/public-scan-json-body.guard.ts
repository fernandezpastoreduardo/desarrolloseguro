import { CanActivate, ExecutionContext, HttpException, HttpStatus } from "@nestjs/common";

const JSON_CONTENT_TYPE = /^application\/json\s*(?:;|$)/iu;

/**
 * Las rutas que encolan un análisis solo admiten JSON. Sin casilla, un formulario `urlencoded` de otra web bastaba
 * para que el navegador de sus visitantes pidiera análisis: un envío así no pasa preflight y CORS no lo frena. Exigir
 * `application/json` obliga al preflight, que solo se concede a los orígenes permitidos.
 */
export class PublicScanJsonBodyGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<{ headers?: Record<string, unknown> }>();
    const contentType = request.headers?.["content-type"];
    if (typeof contentType === "string" && JSON_CONTENT_TYPE.test(contentType)) return true;
    throw new HttpException("unsupported_media_type", HttpStatus.UNSUPPORTED_MEDIA_TYPE);
  }
}
