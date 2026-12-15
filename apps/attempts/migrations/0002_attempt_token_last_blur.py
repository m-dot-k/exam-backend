import secrets

from django.db import migrations, models

import apps.attempts.models


def fill_tokens(apps, schema_editor):
    Attempt = apps.get_model("attempts", "Attempt")
    for attempt in Attempt.objects.filter(token__isnull=True):
        attempt.token = secrets.token_urlsafe(24)
        attempt.save(update_fields=["token"])


class Migration(migrations.Migration):
    dependencies = [
        ("attempts", "0001_initial"),
    ]

    operations = [
        migrations.AddField(
            model_name="attempt",
            name="last_blur_at",
            field=models.DateTimeField(blank=True, null=True),
        ),
        # Уникальное поле добавляем в три шага, чтобы у старых попыток не было одинаковых токенов.
        migrations.AddField(
            model_name="attempt",
            name="token",
            field=models.CharField(max_length=64, null=True),
        ),
        migrations.RunPython(fill_tokens, migrations.RunPython.noop),
        migrations.AlterField(
            model_name="attempt",
            name="token",
            field=models.CharField(
                default=apps.attempts.models.generate_attempt_token, max_length=64, unique=True
            ),
        ),
    ]
