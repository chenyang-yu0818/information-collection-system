from django.http import JsonResponse
from django.views.decorators.http import require_GET


@require_GET
def health(request):
    return JsonResponse(
        {
            "ok": True,
            "service": "information-collection-system",
            "backend": "django",
            "django": "6.x",
            "language": "zh-hans",
        }
    )
