CREATE TABLE "database_environment_stamps" (
    "id" INTEGER NOT NULL,
    "environment" TEXT NOT NULL,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "database_environment_stamps_pkey" PRIMARY KEY ("id")
);
