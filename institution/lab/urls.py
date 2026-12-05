from django.http import JsonResponse
from django.urls import path
from . import views
from .analyst import explain
from .jobs import jobs, job_detail
from .notebooks import import_notebook

urlpatterns = [
    path("", views.home),
    path("v1/health", lambda request: JsonResponse({"local": True, "mode": "fake"})),
    path("v1/session", views.session),
    path("v1/register", views.register),
    path("v1/login", views.sign_in),
    path("v1/logout", views.sign_out),
    path("v1/account", views.account),
    path("v1/jobs", jobs),
    path("v1/jobs/<uuid:pk>", job_detail),
    path("v1/items", views.items),
    path("v1/items/import-notebook", import_notebook),
    path("v1/items/<uuid:pk>", views.item),
    path("v1/desk", views.desk),
    path("v1/desk/preview", views.preview),
    path("v1/desk/reviews/<uuid:pk>", views.confirm),
    path("v1/desk/<str:action>", views.desk_action),
    path("v1/analyst", explain),
]

from pathlib import Path
from django.http import FileResponse

assets = Path(__file__).resolve().parents[1] / "assets"
urlpatterns += [
    path(
        "assets/desk.css",
        lambda r: FileResponse(
            (assets / "desk.css").open("rb"), content_type="text/css"
        ),
    ),
    path(
        "assets/desk.js",
        lambda r: FileResponse(
            (assets / "desk.js").open("rb"), content_type="text/javascript"
        ),
    ),
]
