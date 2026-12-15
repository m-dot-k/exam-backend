from rest_framework import serializers

from .models import Direction, Group, Student, Subject, University


class UniversitySerializer(serializers.ModelSerializer):
    class Meta:
        model = University
        fields = "__all__"


class DirectionSerializer(serializers.ModelSerializer):
    class Meta:
        model = Direction
        fields = "__all__"


class SubjectSerializer(serializers.ModelSerializer):
    class Meta:
        model = Subject
        fields = ["id", "name"]


class StudentSerializer(serializers.ModelSerializer):
    class Meta:
        model = Student
        fields = ["id", "group", "full_name"]


class GroupSerializer(serializers.ModelSerializer):
    students_count = serializers.IntegerField(source="students.count", read_only=True)

    class Meta:
        model = Group
        fields = ["id", "university", "direction", "name", "academic_year", "students_count"]

    def validate(self, attrs):
        direction = attrs.get("direction")
        university = attrs.get("university") or getattr(self.instance, "university", None)
        if direction and university and direction.university_id != university.id:
            raise serializers.ValidationError({"direction": "Направление другого вуза."})
        return attrs


class StudentsBulkSerializer(serializers.Serializer):
    """Вставка списка ФИО столбиком: одна строка — один студент."""

    text = serializers.CharField()

    def validate_text(self, value):
        names = [" ".join(line.split()) for line in value.splitlines()]
        names = list(dict.fromkeys(n for n in names if n))  # без пустых и дублей
        if not names:
            raise serializers.ValidationError("Список пуст.")
        return names
