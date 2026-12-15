from django.contrib import admin

from .models import Direction, Group, Student, Subject, University


class StudentInline(admin.TabularInline):
    model = Student
    extra = 0


@admin.register(Group)
class GroupAdmin(admin.ModelAdmin):
    list_display = ("name", "university", "direction", "academic_year")
    list_filter = ("university", "academic_year")
    inlines = [StudentInline]


admin.site.register([University, Direction, Subject, Student])
