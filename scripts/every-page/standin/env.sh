# Settings of the stand-in server. Switches: .github/fly-env-desired-state.json of the server (what the live server has). Every key here is made up, and made anew at each start.
unset HTTPS_PROXY HTTP_PROXY https_proxy http_proxy ALL_PROXY all_proxy ANTHROPIC_API_KEY OPENAI_API_KEY GH_TOKEN GITHUB_TOKEN ANTHROPIC_BASE_URL
export RP="${RP:-$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)}"; [ -f "$RP/local.env" ] && . "$RP/local.env"
export RP_W="${RP_W:?the folder of the server code}" RP_PG="${RP_PG:-$RP/run/pg}" RP_API="${RP_API:-8760}" RP_SUP="${RP_SUP:-8761}" RP_FRONT="${RP_FRONT:-8443}" RP_DB="${RP_DB:-5599}" RP_WALK="${RP_WALK:-8769}"
export RP_CERTS="${RP_CERTS:-$RP/run/certs}" NODE_EXTRA_CA_CERTS="${RP_CERTS:-$RP/run/certs}/ca.pem"
export NODE_ENV=development PORT=$RP_API TZ=UTC
export DATABASE_URL="postgresql://postgres@127.0.0.1:$RP_DB/rp?connection_limit=10" DIRECT_URL="postgresql://postgres@127.0.0.1:$RP_DB/rp"
export SUPABASE_URL="https://localhost:$RP_FRONT/supa" SUPABASE_REDIRECT_URL=tgp://verified USDA_API_KEY=made-up CORS_ORIGINS="https://localhost:$RP_FRONT"
export PUBLIC_INVITE_BASE_URL="https://localhost:$RP_FRONT/join" DATA_EXPORT_FS_DIR=$RP/state/exports RECEIPT_FS_DIR=$RP/state/receipts LOG_LEVEL=log
export ANTHROPIC_API_KEY=made-up PHOTO_CHECK_OPENAI_API_KEY=made-up OPENAI_API_KEY=made-up
export RATELIMIT_ENABLED=${RATELIMIT_ENABLED:-off} # a walk opens a hundred pages in minutes, a person does not
export FEATURE_AI_CONSENT_LEDGER_ENABLED='true'
export FEATURE_CONTRACTS_ENABLED='false' # unset on the live server = off there, but on under NODE_ENV=development
export FEATURE_COMMUNITY_API='true'
export FEATURE_COMMUNITY_POSTS='true'
export FEATURE_COMMUNITY_MESSAGES='true'
export FEATURE_COMMUNITY_PUSH='true'
export FEATURE_COMMUNITY_REALTIME='true'
export FEATURE_COMMUNITY_VOICE_NOTES='true'
export FEATURE_COMMUNITY_IMAGES='true'
export FEATURE_COMMUNITY_SPACE_PUSH='true'
export FEATURE_COMMUNITY_MENTIONS='true'
export FEATURE_COMMUNITY_DM='true'
export FEATURE_COMMUNITY_ACKS='true'
export FEATURE_COMMUNITY_PLAN_TAGS='true'
export FEATURE_COMMUNITY_SEARCH='true'
export FEATURE_COMMUNITY_CHALLENGES='true'
export FEATURE_COMMUNITY_EVENTS='true'
export FEATURE_COMMUNITY_CLASSROOM_POSTS='true'
export FEATURE_MESSAGING_CORE_V2='true'
export BOOKING_REMINDERS_ENABLED='on'
export FEATURE_COACHLESS_HOME='true'
export CRISP_ENABLED='false'
export FEATURE_WEARABLES_INGEST_POST='true'
export FEATURE_MWB_TEMPLATES='true'
export FEATURE_MWB_AUTOSAVE_UNDO='true'
export FEATURE_MWB_AI_LIVE_CREATE='true'
export AI_GATEWAY_ENABLED='true'
export AI_GATEWAY_PROVIDER='anthropic'
export AI_GATEWAY_CAPABILITIES='draft.create_workout_plan,draft.edit_workout_plan,wearable_insight.client,wearable_insight.coach,draft.coach_message'
export FEATURE_NAMED_REGIMES='true'
export FEATURE_DUNNING_V2='true'
export FEATURE_COACH_CODE_TOOLS='true'
export FEATURE_COACH_BROADCASTS='true'
export FEATURE_COACH_PAYMENT_ACTIONS='true'
export FEATURE_ROMAN_CHAT_ENABLED='true'
export FEATURE_ROMAN_ADJUST_ENABLED='true'
export FEATURE_CLIENT_PATH_COPILOT='true'
export FEATURE_ROMAN_MEMORY='true'
export FEATURE_ROMAN_PLAYBOOK='true'
export FEATURE_ROMAN_TOOLS='true'
export FEATURE_ROMAN_COACH_REVIEWED_AT='true'
export FEATURE_ROMAN_FIRST_PAYMENT='true'
export FEATURE_ROMAN_THREE_ARC_COUNTS='true'
export FEATURE_ROMAN_COPY_V2='true'
export APPLE_AUDIENCES='com.growthproject.app'
export GDPR_SCRUB_DRY_RUN='false'
export ZOOM_ENABLED='false'
export FEATURE_PLAN_RENEWAL='true'
export FEATURE_ROMAN_CRISIS_ALERT='true'
export FEATURE_WEARABLES_CLOUD_CONNECTORS='true'
export RECONCILIATION_DAILY_ENABLED='true'
export GUEST_PAY_PAGE_ENABLED='true'
export CRON_COACH_AI_INSIGHT='on'
# made-up secrets: the same for one machine, never kept
mkdir -p "$RP/state"; [ -f "$RP/state/made-up.env" ] || for n in MWB_AUTOSAVE_LOCK_TOKEN_SECRET SUPABASE_SERVICE_ROLE_KEY SUPABASE_ANON_KEY VOICE_KEY_SIGNING_SECRET SIGNUP_MARKER_SIGNING_SECRET PUBLIC_LISTING_CURSOR_SECRET RECENT_AUTH_SECRET JWT_SECRET DELETION_RECEIPT_SECRET CHECKOUT_RECOVERY_SECRET EMAIL_UNSUBSCRIBE_SECRET LANDING_VIEW_HASH_SECRET GUEST_CHECKOUT_PII_SALT; do echo "export $n=made-up-$(openssl rand -hex 32)"; done > "$RP/state/made-up.env"
. "$RP/state/made-up.env"
