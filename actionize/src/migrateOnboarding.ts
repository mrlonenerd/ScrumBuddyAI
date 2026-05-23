import { pool } from "./db";

export async function runOnboardingMigrations(): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    // user_roles table (missing from auth migrations)
    await client.query(`
      CREATE TABLE IF NOT EXISTS user_roles (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID REFERENCES users(id) ON DELETE CASCADE,
        role VARCHAR(255) NOT NULL,
        responsibilities TEXT[] DEFAULT '{}',
        capacity VARCHAR(50),
        skill_level VARCHAR(50),
        assignment_score JSONB DEFAULT '{}',
        set_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW(),
        UNIQUE(user_id)
      )
    `);

    // onboarding_progress
    await client.query(`
      CREATE TABLE IF NOT EXISTS onboarding_progress (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        step VARCHAR(50) NOT NULL,
        step_data JSONB DEFAULT '{}',
        completed_at TIMESTAMPTZ,
        skipped_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW(),
        UNIQUE(user_id, step)
      )
    `);

    // onboarding_skips
    await client.query(`
      CREATE TABLE IF NOT EXISTS onboarding_skips (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        step VARCHAR(50) NOT NULL,
        reason VARCHAR(255),
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    // onboarding_analytics
    await client.query(`
      CREATE TABLE IF NOT EXISTS onboarding_analytics (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        total_time_spent INTEGER,
        steps_completed INTEGER,
        steps_skipped INTEGER,
        integrations_connected INTEGER,
        first_task_created BOOLEAN DEFAULT false,
        completion_date TIMESTAMPTZ,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        UNIQUE(user_id)
      )
    `);

    // Add onboarding columns to users (idempotent)
    await client.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
          WHERE table_name = 'users' AND column_name = 'onboarding_started') THEN
          ALTER TABLE users ADD COLUMN onboarding_started BOOLEAN DEFAULT false;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
          WHERE table_name = 'users' AND column_name = 'onboarding_completed') THEN
          ALTER TABLE users ADD COLUMN onboarding_completed BOOLEAN DEFAULT false;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
          WHERE table_name = 'users' AND column_name = 'onboarding_completed_at') THEN
          ALTER TABLE users ADD COLUMN onboarding_completed_at TIMESTAMPTZ;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
          WHERE table_name = 'users' AND column_name = 'onboarding_step') THEN
          ALTER TABLE users ADD COLUMN onboarding_step INTEGER DEFAULT 0;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
          WHERE table_name = 'users' AND column_name = 'onboarding_started_at') THEN
          ALTER TABLE users ADD COLUMN onboarding_started_at TIMESTAMPTZ;
        END IF;
      END $$;
    `);

    // Add onboarding columns to user_profiles
    await client.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
          WHERE table_name = 'user_profiles' AND column_name = 'bio') THEN
          ALTER TABLE user_profiles ADD COLUMN bio TEXT;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
          WHERE table_name = 'user_profiles' AND column_name = 'title') THEN
          ALTER TABLE user_profiles ADD COLUMN title VARCHAR(255);
        END IF;
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
          WHERE table_name = 'user_profiles' AND column_name = 'timezone') THEN
          ALTER TABLE user_profiles ADD COLUMN timezone VARCHAR(50) DEFAULT 'UTC';
        END IF;
      END $$;
    `);

    // Add onboarding columns to notification_preferences
    await client.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
          WHERE table_name = 'notification_preferences' AND column_name = 'quiet_hours_start') THEN
          ALTER TABLE notification_preferences ADD COLUMN quiet_hours_start TIME;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
          WHERE table_name = 'notification_preferences' AND column_name = 'quiet_hours_end') THEN
          ALTER TABLE notification_preferences ADD COLUMN quiet_hours_end TIME;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
          WHERE table_name = 'notification_preferences' AND column_name = 'email_frequency') THEN
          ALTER TABLE notification_preferences ADD COLUMN email_frequency VARCHAR(50) DEFAULT 'digest';
        END IF;
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
          WHERE table_name = 'notification_preferences' AND column_name = 'inapp_sound') THEN
          ALTER TABLE notification_preferences ADD COLUMN inapp_sound BOOLEAN DEFAULT true;
        END IF;
      END $$;
    `);

    // Ensure user_roles has all required columns (idempotent)
    await client.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
          WHERE table_name = 'user_roles' AND column_name = 'updated_at') THEN
          ALTER TABLE user_roles ADD COLUMN updated_at TIMESTAMPTZ DEFAULT NOW();
        END IF;
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
          WHERE table_name = 'user_roles' AND column_name = 'capacity') THEN
          ALTER TABLE user_roles ADD COLUMN capacity VARCHAR(50);
        END IF;
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
          WHERE table_name = 'user_roles' AND column_name = 'skill_level') THEN
          ALTER TABLE user_roles ADD COLUMN skill_level VARCHAR(50);
        END IF;
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
          WHERE table_name = 'user_roles' AND column_name = 'assignment_score') THEN
          ALTER TABLE user_roles ADD COLUMN assignment_score JSONB DEFAULT '{}';
        END IF;
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
          WHERE table_name = 'user_roles' AND column_name = 'responsibilities') THEN
          ALTER TABLE user_roles ADD COLUMN responsibilities TEXT[] DEFAULT '{}';
        END IF;
      END $$;
    `);

    // Add columns to team_members and teams
    await client.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
          WHERE table_name = 'team_members' AND column_name = 'confirmed_onboarding') THEN
          ALTER TABLE team_members ADD COLUMN confirmed_onboarding BOOLEAN DEFAULT false;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns 
          WHERE table_name = 'teams' AND column_name = 'member_onboarded_count') THEN
          ALTER TABLE teams ADD COLUMN member_onboarded_count INTEGER DEFAULT 0;
        END IF;
      END $$;
    `);

    await client.query("COMMIT");
    console.log("[DB] Onboarding migrations complete.");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
