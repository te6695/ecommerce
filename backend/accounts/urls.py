from django.urls import path
from rest_framework_simplejwt.views import TokenRefreshView
from . import views


urlpatterns = [
    # ---------- auth ----------
     path("signup/", views.CustomerSignupView.as_view()),
     path("signup/verify/", views.VerifySignupOTPView.as_view()),
     path("signup/resend/", views.ResendSignupOTPView.as_view()),
     path("google/", views.GoogleAuthView.as_view()),
     path("profile/complete/", views.CompleteProfileView.as_view()),
     path("profile/", views.ProfileUpdateView.as_view()),
     path("login/", views.LoginView.as_view()),
     path("telegram/login/", views.TelegramLoginWidgetView.as_view()),
     path("token/refresh/", TokenRefreshView.as_view()),
     path("me/", views.MeView.as_view()),
# ---------- telegram ----------
    path("telegram/link/", views.GenerateTelegramLinkView.as_view()),
    path("telegram/webhook/", views.TelegramWebhookView.as_view()),

    # ---------- 2FA ----------
    path("2fa/setup/", views.Setup2FAView.as_view()),
    path("2fa/verify-setup/", views.Verify2FASetupView.as_view()),
    path("2fa/login/", views.TwoFactorLoginView.as_view()),
    path("2fa/disable/", views.Disable2FAView.as_view()),

    # ---------- password ----------
    path("password/change/", views.ChangePasswordView.as_view()),
    path("password/set/", views.SetPasswordView.as_view()),
    path("password/reset/request/", views.RequestPasswordResetView.as_view()),
    path("password/reset/verify/", views.VerifyOTPView.as_view()),
    path("password/reset/confirm/", views.ResetPasswordView.as_view()),

    # ---------- admin: users ----------
    path("users/", views.UserListView.as_view()),
    path("users/create-manager/", views.CreateManagerView.as_view()),
    path("users/<uuid:user_id>/block/", views.BlockCustomerView.as_view()),

    # ---------- admin: permissions ----------
    path("permissions/catalog/", views.PermissionCatalogView.as_view()),
    path("permissions/override/", views.OverrideCreateUpdateView.as_view()),
    path("permissions/override/user/<uuid:user_id>/", views.UserOverrideListView.as_view()),
    path("permissions/override/<int:override_id>/", views.OverrideDeleteView.as_view()),
    path("system-settings/", views.SystemSettingsView.as_view(), name="system-settings"),

    # ---------- appeals ----------
    path("appeal/", views.AccountAppealView.as_view()),
    path("appeals/", views.AdminAppealListView.as_view()),
    path("appeals/pending-count/", views.AdminPendingAppealCountView.as_view()),
    path("appeals/<int:appeal_id>/review/", views.AdminAppealReviewView.as_view()),
    # ---------- notifications ----------
    path(
        "notifications/",
        views.NotificationListView.as_view(),
        name="notifications",
    ),

    path(
        "notifications/<int:notification_id>/read/",
        views.NotificationMarkReadView.as_view(),
        name="notification-read",
    ),

    path(
        "notifications/read-all/",
        views.NotificationMarkAllReadView.as_view(),
        name="notification-read-all",
    ),

    path(
        "notifications/unread-count/",
        views.NotificationUnreadCountView.as_view(),
        name="notification-unread-count",
    ),
    path(
        "notifications/<int:notification_id>/delete/",
        views.NotificationDeleteView.as_view(),
        name="notification-delete",
    ),
    path("staff/profile/", views.StaffProfileUpdateView.as_view(), name="staff-profile"),
    path("staff/change-password/", views.StaffChangePasswordView.as_view(), name="staff-change-password"),
    path("staff/email/request/", views.RequestEmailChangeView.as_view()),
    path("staff/email/confirm/", views.ConfirmEmailChangeView.as_view()),    
    path("chat/", views.AIChatbotView.as_view(), name="ai_chatbot"),
]