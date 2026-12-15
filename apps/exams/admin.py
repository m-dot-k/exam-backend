from django.contrib import admin

from .models import OpenKey, Option, Question, Test, Ticket, TicketTemplate


class OptionInline(admin.TabularInline):
    model = Option
    extra = 0


class OpenKeyInline(admin.StackedInline):
    model = OpenKey
    extra = 0


@admin.register(Question)
class QuestionAdmin(admin.ModelAdmin):
    list_display = ("number", "test", "type", "text")
    list_filter = ("type",)
    inlines = [OptionInline, OpenKeyInline]


@admin.register(Test)
class TestAdmin(admin.ModelAdmin):
    list_display = ("id", "subject", "group", "teacher", "status", "created_at")
    list_filter = ("status", "teacher")


admin.site.register([Ticket, TicketTemplate])
