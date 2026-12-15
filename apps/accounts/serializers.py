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

    def validate_grade_bounds(self, value):
        if not isinstance(value, dict):
            raise serializers.ValidationError("Ожидается объект с границами оценок.")
        from .models import default_grade_bounds
        bounds = default_grade_bounds()
        if set(value) - set(bounds) or any(type(v) is not int for v in value.values()):
            raise serializers.ValidationError("Укажите целые проценты для границ оценок.")
        bounds.update(value)
        if not 0 < bounds["satisfactory"] < bounds["good"] < bounds["excellent"] <= 100:
            raise serializers.ValidationError("Границы должны возрастать от 1 до 100.")
        return bounds

    default_open_threshold = serializers.IntegerField(min_value=1, max_value=100, required=False)
