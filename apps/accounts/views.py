from drf_spectacular.utils import extend_schema
from rest_framework import generics, status
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import TeacherSettings
from .serializers import ChangePasswordSerializer, TeacherSerializer, TeacherSettingsSerializer


class MeView(generics.RetrieveAPIView):
    serializer_class = TeacherSerializer

    def get_object(self):
        return self.request.user


class ChangePasswordView(APIView):
    @extend_schema(request=ChangePasswordSerializer, responses={204: None})
    def post(self, request):
        serializer = ChangePasswordSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        request.user.set_password(serializer.validated_data["new_password"])
        request.user.save(update_fields=["password"])
        return Response(status=status.HTTP_204_NO_CONTENT)


class SettingsView(generics.RetrieveUpdateAPIView):
    serializer_class = TeacherSettingsSerializer
    http_method_names = ["get", "put", "patch"]

    def get_object(self):
        obj, _ = TeacherSettings.objects.get_or_create(teacher=self.request.user)
        return obj
