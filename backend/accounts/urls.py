from django.urls import path
from rest_framework_simplejwt.views import TokenRefreshView
from . import views


urlpatterns = [
    # ============================================================
    # AUTH — signup / login / profile
    # ============================================================
    path("signup/", views.CustomerSignupView.as_view(), name="signup"),
    path("signup/verify/", views.VerifySignupOTPView.as_view(), name="signup-verify"),
    path("signup/resend/", views.ResendSignupOTPView.as_view(), name="signup-resend"),
    path("google/", views.GoogleAuthView.as_view(), name="google-auth"),
    path("profile/complete/", views.CompleteProfileView.as_view(), name="profile-complete"),
    path("profile/", views.ProfileUpdateView.as_view(), name="profile-update"),
    path("login/", views.LoginView.as_view(), name="login"),
    path("token/refresh/", TokenRefreshView.as_view(), name="token-refresh"),
    path("me/", views.MeView.as_view(), name="me"),

    # ============================================================
    # TELEGRAM — linking, login (customers only), admin webhook
    # ============================================================
    # Link a customer account to Telegram (returns t.me deep-link)
    path("telegram/link/", views.GenerateTelegramLinkView.as_view(), name="telegram-link"),
    path("telegram/unlink/", views.UnlinkTelegramView.as_view(), name="telegram-unlink"),
    # Bot webhook — support, /status, /support, admin /toggle, replies
    path("telegram/webhook/", views.TelegramWebhookView.as_view(), name="telegram-webhook"),

    # Login option A: Telegram Login Widget (JS on the web page)
    # NOTE: kept at the original path for backwards compatibility
    path("telegram/login/", views.TelegramLoginWidgetView.as_view(), name="telegram-widget-login"),

    # Login option B: "code via bot, type on web" (recommended)
    path(
        "telegram/request-login-code/",
        views.TelegramRequestLoginCodeView.as_view(),
        name="telegram-request-login-code",
    ),
    path(
        "telegram/verify-login-code/",
        views.TelegramVerifyLoginCodeView.as_view(),
        name="telegram-verify-login-code",
    ),

    # Admin: read/write bot feature flags from the web UI
    # (same singleton the bot's /toggle command flips)
    path(
        "telegram/feature-toggle/",
        views.TelegramFeatureToggleView.as_view(),
        name="telegram-feature-toggle",
    ),

    # ============================================================
    # 2FA
    # ============================================================
    path("2fa/setup/", views.Setup2FAView.as_view(), name="2fa-setup"),
    path("2fa/verify-setup/", views.Verify2FASetupView.as_view(), name="2fa-verify-setup"),
    path("2fa/login/", views.TwoFactorLoginView.as_view(), name="2fa-login"),
    path("2fa/disable/", views.Disable2FAView.as_view(), name="2fa-disable"),

    # ============================================================
    # PASSWORD
    # ============================================================
    path("password/change/", views.ChangePasswordView.as_view(), name="password-change"),
    path("password/set/", views.SetPasswordView.as_view(), name="password-set"),
    path("password/reset/request/", views.RequestPasswordResetView.as_view(), name="password-reset-request"),
    path("password/reset/verify/", views.VerifyOTPView.as_view(), name="password-reset-verify"),
    path("password/reset/confirm/", views.ResetPasswordView.as_view(), name="password-reset-confirm"),

    # ============================================================
    # ADMIN — users
    # ============================================================
    path("users/", views.UserListView.as_view(), name="user-list"),
    path("users/create-manager/", views.CreateManagerView.as_view(), name="user-create-manager"),
    path("users/<uuid:user_id>/block/", views.BlockCustomerView.as_view(), name="user-block"),

    # ============================================================
    # ADMIN — permissions
    # ============================================================
    path("permissions/catalog/", views.PermissionCatalogView.as_view(), name="permission-catalog"),
    path("permissions/override/", views.OverrideCreateUpdateView.as_view(), name="permission-override"),
    path(
        "permissions/override/user/<uuid:user_id>/",
        views.UserOverrideListView.as_view(),
        name="permission-override-by-user",
    ),
    path(
        "permissions/override/<int:override_id>/",
        views.OverrideDeleteView.as_view(),
        name="permission-override-delete",
    ),

    # ============================================================
    # SYSTEM SETTINGS (site-wide)
    # ============================================================
    path("system-settings/", views.SystemSettingsView.as_view(), name="system-settings"),

    # ============================================================
    # APPEALS
    # ============================================================
    path("appeal/", views.AccountAppealView.as_view(), name="appeal-create"),
    path("appeals/", views.AdminAppealListView.as_view(), name="appeal-list"),
    path("appeals/pending-count/", views.AdminPendingAppealCountView.as_view(), name="appeal-pending-count"),
    path(
        "appeals/<int:appeal_id>/review/",
        views.AdminAppealReviewView.as_view(),
        name="appeal-review",
    ),

    # ============================================================
    # NOTIFICATIONS (web push surface — same rows the bot writes)
    # ============================================================
    path("notifications/", views.NotificationListView.as_view(), name="notifications"),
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

    # ============================================================
    # STAFF — profile, password, email change
    # ============================================================
    path("staff/profile/", views.StaffProfileUpdateView.as_view(), name="staff-profile"),
    path(
        "staff/change-password/",
        views.StaffChangePasswordView.as_view(),
        name="staff-change-password",
    ),
    path("staff/email/request/", views.RequestEmailChangeView.as_view(), name="staff-email-request"),
    path("staff/email/confirm/", views.ConfirmEmailChangeView.as_view(), name="staff-email-confirm"),

    # ============================================================
    # AI CHAT (web)
    # ============================================================
    path("chat/", views.AIChatbotView.as_view(), name="ai-chatbot"),
]