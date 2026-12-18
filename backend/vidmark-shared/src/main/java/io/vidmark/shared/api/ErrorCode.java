package io.vidmark.shared.api;

/**
 * Stable API error codes. The HTTP status is a transport concern; the code is the contract.
 */
public enum ErrorCode {
    VALIDATION_ERROR(400),
    INVALID_URL(400),
    UNAUTHENTICATED(401),
    INVALID_CREDENTIALS(401),
    EMAIL_NOT_VERIFIED(401),
    REFRESH_REUSE_DETECTED(401),
    ACCOUNT_DELETION_IN_PROGRESS(401),
    CSRF_FAILED(403),
    FORBIDDEN(403),
    CONSENT_REQUIRED(403),
    SCOPE_REQUIRED(403),
    WEB_CLIENT_REQUIRED(403),
    REAUTH_REQUIRED(403),
    NOT_FOUND(404),
    METHOD_NOT_ALLOWED(405),
    CONFLICT(409),
    VERSION_CONFLICT(409),
    EXPORT_NOT_READY(409),
    EXPORT_EXPIRED(409),
    REQUEST_NOT_CANCELLABLE(409),
    PAYLOAD_TOO_LARGE(413),
    UNSUPPORTED_MEDIA_TYPE(415),
    RATE_LIMITED(429),
    USAGE_OPERATIONAL_LIMIT_REACHED(429),
    INTERNAL_ERROR(500),
    FEATURE_UNAVAILABLE(503);

    private final int httpStatus;

    ErrorCode(int httpStatus) {
        this.httpStatus = httpStatus;
    }

    public int httpStatus() {
        return httpStatus;
    }
}
