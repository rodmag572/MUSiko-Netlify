from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
APP = (ROOT / 'app.js').read_text(encoding='utf-8')
SPOTIFY = (ROOT / 'spotify-integration.js').read_text(encoding='utf-8')
HTML = (ROOT / 'index.html').read_text(encoding='utf-8')


class FrontendContractTests(unittest.TestCase):
    def test_oauth_pkce_state_and_verifier_are_used(self):
        self.assertIn('code_challenge_method: \'S256\'', SPOTIFY)
        self.assertIn('musiko_spotify_verifier', SPOTIFY)
        self.assertIn('musiko_spotify_state', SPOTIFY)
        self.assertIn('returnedState !== expectedState', SPOTIFY)

    def test_refresh_token_rotation_is_preserved(self):
        self.assertIn('grant_type: \'refresh_token\'', SPOTIFY)
        self.assertIn('payload.refresh_token || tokenData.refresh_token', SPOTIFY)
        self.assertIn('scheduleTokenRefresh()', SPOTIFY)

    def test_search_respects_ten_result_limit(self):
        self.assertIn('type=track&limit=10', SPOTIFY)

    def test_playlist_uses_current_items_endpoint(self):
        self.assertIn('/playlists/${encodeURIComponent(playlistId)}/items', SPOTIFY)
        self.assertNotIn('/playlists/${encodeURIComponent(playlistId)}/tracks', SPOTIFY)

    def test_player_supports_start_and_duration_modes(self):
        self.assertIn('position_ms: startMs', SPOTIFY)
        for value in ('value="15"', 'value="30"', 'value="60"', 'value="full"'):
            self.assertIn(value, HTML)
        self.assertIn('player.seek(value)', SPOTIFY)
        self.assertIn('player.setVolume', SPOTIFY)

    def test_bracket_waits_for_audio_stop_before_transition(self):
        self.assertIn("await stopLocalPreview();onChoose(chosen,pair)", APP)

    def test_tournament_progress_is_persisted(self):
        self.assertIn('function saveTournamentState()', APP)
        self.assertIn('function restoreTournamentState()', APP)
        self.assertIn('saveTournamentState();', APP)

    def test_production_redirect_configuration_is_present(self):
        self.assertIn('spotifyRedirectUri', (ROOT / 'config.js').read_text(encoding='utf-8'))
        self.assertIn('spotify-redirect-uri', HTML)


if __name__ == '__main__':
    unittest.main()
