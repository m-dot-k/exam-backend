from django.contrib import admin

from .models import Answer, Attempt


class AnswerInline(admin.TabularInline):
    model = Answer
    extra = 0


@admin.register(Attempt)
class AttemptAdmin(admin.ModelAdmin):
    list_display = ("student", "test", "status", "score", "blur_count", "ip", "ip_conflict")
    list_filter = ("status", "ip_conflict")
    inlines = [AnswerInline]
