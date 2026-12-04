import time
from django.core.management.base import BaseCommand
from django.db import close_old_connections
from lab.jobs import execute_one


class Command(BaseCommand):
    help = "Process owner-scoped bounded native experiments, one at a time."

    def add_arguments(self, parser):
        parser.add_argument(
            "--once", action="store_true", help="Claim at most one job and exit."
        )

    def handle(self, *args, **options):
        while True:
            close_old_connections()
            worked = execute_one()
            if options["once"]:
                return
            if not worked:
                time.sleep(0.25)
