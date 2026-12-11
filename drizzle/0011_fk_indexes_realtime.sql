CREATE INDEX "audit_log_actor_idx" ON "audit_log" USING btree ("actor_id");--> statement-breakpoint
CREATE INDEX "community_settings_updated_by_idx" ON "community_settings" USING btree ("updated_by");--> statement-breakpoint
CREATE INDEX "invites_created_by_idx" ON "invites" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "invites_used_by_idx" ON "invites" USING btree ("used_by");--> statement-breakpoint
CREATE INDEX "lobbies_created_by_idx" ON "lobbies" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "lobbies_season_idx" ON "lobbies" USING btree ("season_id");--> statement-breakpoint
CREATE INDEX "lobbies_server_idx" ON "lobbies" USING btree ("server_id");--> statement-breakpoint
CREATE INDEX "lobby_players_player_idx" ON "lobby_players" USING btree ("player_id");--> statement-breakpoint
CREATE INDEX "match_maps_map_idx" ON "match_maps" USING btree ("map_id");--> statement-breakpoint
CREATE INDEX "match_player_map_stats_player_idx" ON "match_player_map_stats" USING btree ("player_id");--> statement-breakpoint
CREATE INDEX "matches_captain_a_idx" ON "matches" USING btree ("captain_a");--> statement-breakpoint
CREATE INDEX "matches_captain_b_idx" ON "matches" USING btree ("captain_b");--> statement-breakpoint
CREATE INDEX "penalties_lobby_idx" ON "penalties" USING btree ("lobby_id");--> statement-breakpoint
CREATE INDEX "penalties_created_by_idx" ON "penalties" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "penalties_revoked_by_idx" ON "penalties" USING btree ("revoked_by");--> statement-breakpoint
CREATE INDEX "rating_history_match_idx" ON "rating_history" USING btree ("match_id");--> statement-breakpoint
CREATE INDEX "rating_history_season_idx" ON "rating_history" USING btree ("season_id");--> statement-breakpoint
CREATE INDEX "seasons_champion_idx" ON "seasons" USING btree ("champion_id");--> statement-breakpoint
CREATE INDEX "veto_actions_actor_idx" ON "veto_actions" USING btree ("actor_id");--> statement-breakpoint
CREATE INDEX "veto_actions_map_idx" ON "veto_actions" USING btree ("map_id");--> statement-breakpoint
-- Placar salvo avisa quem está com a página do lobby aberta.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (
       SELECT 1 FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'match_maps'
     ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE "match_maps";
  END IF;
END
$$;
