CREATE TABLE "agent_action_executions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"step_key" text NOT NULL,
	"tool_name" text NOT NULL,
	"category" text NOT NULL,
	"action_hash" text NOT NULL,
	"is_side_effect" boolean DEFAULT true NOT NULL,
	"status" text DEFAULT 'in_progress' NOT NULL,
	"summary" text DEFAULT '' NOT NULL,
	"result_data" jsonb,
	"detail" jsonb,
	"error_message" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "agent_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"idempotency_key" text NOT NULL,
	"request_hash" text NOT NULL,
	"user_message" text NOT NULL,
	"status" text DEFAULT 'in_progress' NOT NULL,
	"assistant_response" text,
	"error_code" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "agent_action_executions" ADD CONSTRAINT "agent_action_executions_run_id_agent_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."agent_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_action_executions" ADD CONSTRAINT "agent_action_executions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_runs" ADD CONSTRAINT "agent_runs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "agent_actions_run_step_uidx" ON "agent_action_executions" USING btree ("run_id","step_key");--> statement-breakpoint
CREATE UNIQUE INDEX "agent_actions_inflight_side_effect_uidx" ON "agent_action_executions" USING btree ("user_id","action_hash") WHERE status = 'in_progress' AND is_side_effect = true;--> statement-breakpoint
CREATE INDEX "agent_actions_user_hash_created_idx" ON "agent_action_executions" USING btree ("user_id","action_hash","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "agent_runs_user_idempotency_uidx" ON "agent_runs" USING btree ("user_id","idempotency_key");--> statement-breakpoint
CREATE INDEX "agent_runs_user_hash_created_idx" ON "agent_runs" USING btree ("user_id","request_hash","created_at");