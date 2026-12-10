ALTER POLICY "lobbies_read" ON "lobbies" TO authenticated USING ((select private.is_active_member()));--> statement-breakpoint
ALTER POLICY "lobby_players_read" ON "lobby_players" TO authenticated USING ((select private.is_active_member()));--> statement-breakpoint
ALTER POLICY "maps_read" ON "maps" TO authenticated USING ((select private.is_active_member()));--> statement-breakpoint
ALTER POLICY "match_maps_read" ON "match_maps" TO authenticated USING ((select private.is_active_member()));--> statement-breakpoint
ALTER POLICY "match_players_read" ON "match_players" TO authenticated USING ((select private.is_active_member()));--> statement-breakpoint
ALTER POLICY "matches_read" ON "matches" TO authenticated USING ((select private.is_active_member()));--> statement-breakpoint
ALTER POLICY "players_read" ON "players" TO authenticated USING ((select private.is_active_member()));--> statement-breakpoint
ALTER POLICY "rating_history_read" ON "rating_history" TO authenticated USING ((select private.is_active_member()));--> statement-breakpoint
ALTER POLICY "seasons_read" ON "seasons" TO authenticated USING ((select private.is_active_member()));--> statement-breakpoint
ALTER POLICY "veto_actions_read" ON "veto_actions" TO authenticated USING ((select private.is_active_member()));