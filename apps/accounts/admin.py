from django.contrib import admin
from django.contrib.auth.admin import UserAdmin

from .models import Teacher, TeacherSettings


@admin.register(Teacher)
class TeacherAdmin(UserAdmin):
    fieldsets = UserAdmin.fieldsets + (("Преподаватель", {"fields": ("full_name",)}),)
    list_display = ("username", "full_name", "is_staff")


admin.site.register(TeacherSettings)
