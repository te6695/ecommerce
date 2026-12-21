import { useCallback, useEffect, useState } from "react";
import api from "../api/axios";

export type NotificationItem = {
  id: string;
  notification_type: string;
  title: string;
  message: string;
  link: string | null;
  metadata: Record<string, any>;
  is_read: boolean;
  created_at: string;
  read_at: string | null;
};

export type NotificationType = {
  notifications: NotificationItem[];
  unreadCount: number;
};

export function useNotifications() {
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const fetchNotifications = useCallback(async () => {
    try {
      const { data } = await api.get("/auth/notifications/");

      setNotifications(data.notifications || []);
      setUnreadCount(data.unread_count || 0);
    } catch (err) {
      console.error("Failed to load notifications", err);
    }
  }, []);

  useEffect(() => {
    fetchNotifications();

    const interval = setInterval(fetchNotifications, 30000);

    return () => clearInterval(interval);
  }, [fetchNotifications]);

  const markRead = async (notificationId: string) => {
    try {
      await api.post(
        `/auth/notifications/${notificationId}/read/`
      );

      setNotifications((current) =>
        current.map((notification) =>
          notification.id === notificationId
            ? {
                ...notification,
                is_read: true,
                read_at: new Date().toISOString(),
              }
            : notification
        )
      );

      setUnreadCount((current) => Math.max(0, current - 1));
    } catch (err) {
      console.error("Failed to mark notification as read", err);
    }
  };

  const markAllRead = async () => {
    try {
      await api.post("/auth/notifications/read-all/");

      setNotifications((current) =>
        current.map((notification) => ({
          ...notification,
          is_read: true,
          read_at: new Date().toISOString(),
        }))
      );

      setUnreadCount(0);
    } catch (err) {
      console.error("Failed to mark all notifications as read", err);
    }
  };

  const deleteNotification = async (notificationId: string) => {
    try {
      await api.delete(
        `/auth/notifications/${notificationId}/delete/`
      );

      setNotifications((current) =>
        current.filter(
          (notification) => notification.id !== notificationId
        )
      );

      setUnreadCount((current) => {
        const notification = notifications.find(
          (item) => item.id === notificationId
        );

        if (notification && !notification.is_read) {
          return Math.max(0, current - 1);
        }

        return current;
      });
    } catch (err) {
      console.error("Failed to delete notification", err);
    }
  };

  return {
    notifications,
    unreadCount,
    markRead,
    markAllRead,
    deleteNotification,
    refreshNotifications: fetchNotifications,
  };
}