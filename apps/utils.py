"""Общие помощники."""
from rest_framework import serializers, status
from rest_framework.response import Response


class DetailSerializer(serializers.Serializer):
    detail = serializers.CharField()


def not_implemented(what: str) -> Response:
    """Ответ-заглушка для эндпоинтов, логика которых ещё не написана.

    Схема запроса/ответа уже описана в Swagger, поэтому frontend может верстать по ней.
    """
    return Response(
        {"detail": f"Ещё не реализовано: {what}"}, status=status.HTTP_501_NOT_IMPLEMENTED
    )
