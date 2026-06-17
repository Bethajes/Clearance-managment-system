-- Multi-channel notification preferences and delivery audit trail

CREATE TABLE IF NOT EXISTS notification_channel_preferences (
  id        TEXT NOT NULL,
  "userId"  TEXT NOT NULL,
  channel   TEXT NOT NULL,
  enabled   BOOLEAN NOT NULL DEFAULT true,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT notification_channel_preferences_pkey PRIMARY KEY (id),
  CONSTRAINT notification_channel_preferences_user_channel_key UNIQUE ("userId", channel)
);

CREATE INDEX IF NOT EXISTS notification_channel_preferences_userId_idx
  ON notification_channel_preferences ("userId");

CREATE TABLE IF NOT EXISTS notification_deliveries (
  id              TEXT NOT NULL,
  "userId"        TEXT NOT NULL,
  "eventType"     TEXT NOT NULL,
  channel         TEXT NOT NULL,
  status          TEXT NOT NULL,
  "notificationId" TEXT,
  title           TEXT NOT NULL,
  body            TEXT NOT NULL,
  metadata        JSONB,
  "deliveredAt"   TIMESTAMP(3),
  "createdAt"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT notification_deliveries_pkey PRIMARY KEY (id)
);

CREATE INDEX IF NOT EXISTS notification_deliveries_userId_idx
  ON notification_deliveries ("userId");

CREATE INDEX IF NOT EXISTS notification_deliveries_eventType_idx
  ON notification_deliveries ("eventType");
