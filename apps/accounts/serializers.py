from django.contrib.auth.password_validation import validate_password
from rest_framework import serializers

from .models import Teacher, TeacherSettings


class TeacherSerializer(serializers.ModelSerializer):
    class Meta:
        model = Teacher
        fields = ["id", "username", "full_name"]
        read_only_fields = fields


class ChangePasswordSerializer(serializers.Serializer):
    old_password = serializers.CharField(write_only=True)
    new_password = serializers.CharField(write_only=True)

    def validate_old_password(self, value):
        if not self.context["request"].user.check_password(value):
            raise serializers.ValidationError("Неверный текущий пароль.")
        return value

    def validate_new_password(self, value):
        validate_password(value, self.context["request"].user)
        return value


class TeacherSettingsSerializer(serializers.ModelSerializer):
    class Meta:
        model = TeacherSettings
        exclude = ["id", "teacher"]
