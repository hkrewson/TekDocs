from __future__ import annotations

from drf_spectacular.extensions import OpenApiAuthenticationExtension
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter
from rest_framework import serializers


class BearerTokenAuthenticationScheme(OpenApiAuthenticationExtension):  # type: ignore[no-untyped-call]
    target_class = "apps.accounts.authentication.BearerTokenAuthentication"
    name = "TekDocsBearerToken"

    def get_security_definition(self, auto_schema):  # type: ignore[no-untyped-def]
        del auto_schema
        return {
            "type": "http",
            "scheme": "bearer",
            "bearerFormat": "TekDocs API token",
            "description": "One-time-issued, expiring, Workspace- and permission-scoped TekDocs API token.",
        }


class ApiErrorSerializer(serializers.Serializer):
    status = serializers.IntegerField(min_value=400, max_value=599)
    code = serializers.CharField(max_length=100)
    message = serializers.CharField(max_length=500)
    fields = serializers.DictField(child=serializers.ListField(child=serializers.CharField()), required=False)
    detail = serializers.JSONField(required=False, help_text="Deprecated compatibility detail; use message and fields.")
    request_id = serializers.UUIDField()


class ApiErrorEnvelopeSerializer(serializers.Serializer):
    error = ApiErrorSerializer()


class ApiRootSerializer(serializers.Serializer):
    name = serializers.CharField()
    version = serializers.CharField()
    source_revision = serializers.CharField()
    release_state = serializers.ChoiceField(choices=("development", "candidate", "unreleased", "released", "unknown"))
    status = serializers.CharField()
    api_version = serializers.CharField()
    schema_url = serializers.CharField()
    documentation_url = serializers.CharField()
    conventions = serializers.DictField()


class DiagramQueueSerializer(serializers.Serializer):
    waiting = serializers.IntegerField(min_value=0)
    processing = serializers.IntegerField(min_value=0)
    total = serializers.IntegerField(min_value=0)


class DiagramFailureSerializer(serializers.Serializer):
    code = serializers.CharField()
    occurred_at = serializers.IntegerField(min_value=1)


class DiagramRendererDiagnosticsSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=("ready", "stale", "unavailable", "not_configured"))
    version = serializers.CharField(allow_null=True)
    capacity = serializers.IntegerField(min_value=1)
    queue = DiagramQueueSerializer()
    recent_failures = DiagramFailureSerializer(many=True)
    last_checked_at = serializers.IntegerField(min_value=1, allow_null=True)


class RepositoryStateCountsSerializer(serializers.Serializer):
    never = serializers.IntegerField(min_value=0)
    matched = serializers.IntegerField(min_value=0)
    missing = serializers.IntegerField(min_value=0)
    advanced = serializers.IntegerField(min_value=0)
    mismatched = serializers.IntegerField(min_value=0)
    corrupt = serializers.IntegerField(min_value=0)
    unavailable = serializers.IntegerField(min_value=0)


class RepositoryDiagnosticsSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=("ready", "degraded", "unavailable", "not_configured"))
    total = serializers.IntegerField(min_value=0)
    healthy = serializers.IntegerField(min_value=0)
    degraded = serializers.IntegerField(min_value=0)
    blocked = serializers.IntegerField(min_value=0)
    unknown = serializers.IntegerField(min_value=0)
    states = RepositoryStateCountsSerializer()
    last_checked_at = serializers.DateTimeField(allow_null=True)
    repair = serializers.ChoiceField(choices=("reconcile_to_accepted",), allow_null=True)


class SystemDiagnosticsSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=("ready", "degraded"))
    checked_at = serializers.DateTimeField()
    application_version = serializers.CharField()
    source_revision = serializers.CharField()
    release_state = serializers.ChoiceField(choices=("development", "candidate", "unreleased", "released", "unknown"))
    database = serializers.ChoiceField(choices=("ready",))
    diagram_renderer = DiagramRendererDiagnosticsSerializer()
    repositories = RepositoryDiagnosticsSerializer()
    valkey = serializers.ChoiceField(choices=("ready", "degraded", "unavailable", "not_configured"))


IDEMPOTENCY_KEY_PARAMETER = OpenApiParameter(
    name="Idempotency-Key",
    type=OpenApiTypes.STR,
    location=OpenApiParameter.HEADER,
    required=False,
    description=(
        "An opaque 8–200 character retry key. It is meaningful only on operations that explicitly declare it; "
        "such operations return the same domain outcome when retried with the same request semantics."
    ),
)


def public_api_postprocessing(result, generator, request, public):  # type: ignore[no-untyped-def]
    """Attach cross-cutting response/error components without changing domain schemas."""

    del generator, request, public
    schemas = result.setdefault("components", {}).setdefault("schemas", {})
    schemas.setdefault(
        "ApiError",
        {
            "type": "object",
            "required": ["status", "code", "message", "request_id"],
            "properties": {
                "status": {"type": "integer", "minimum": 400, "maximum": 599},
                "code": {"type": "string", "maxLength": 100},
                "message": {"type": "string", "maxLength": 500},
                "fields": {
                    "type": "object",
                    "additionalProperties": {"type": "array", "items": {"type": "string"}},
                },
                "detail": {"description": "Deprecated compatibility detail; use message and fields."},
                "request_id": {"type": "string", "format": "uuid"},
            },
        },
    )
    schemas.setdefault(
        "ApiErrorEnvelope",
        {
            "type": "object",
            "required": ["error"],
            "properties": {"error": {"$ref": "#/components/schemas/ApiError"}},
        },
    )
    response_header = {
        "description": "Server-generated request correlation UUID.",
        "schema": {"type": "string", "format": "uuid"},
    }
    for path, path_item in result.get("paths", {}).items():
        if not path.startswith("/api/v1"):
            continue
        for method, operation in path_item.items():
            if method not in {"get", "post", "put", "patch", "delete"}:
                continue
            for status, response in operation.get("responses", {}).items():
                if "$ref" in response:
                    continue
                response.setdefault("headers", {}).setdefault("X-Request-ID", response_header)
                if str(status).startswith(("4", "5")):
                    response.setdefault("content", {}).setdefault(
                        "application/json", {"schema": {"$ref": "#/components/schemas/ApiErrorEnvelope"}}
                    )
    return result
