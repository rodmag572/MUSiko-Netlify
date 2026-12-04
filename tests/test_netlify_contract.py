import json
import pathlib
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]

class NetlifyContractTests(unittest.TestCase):
    def test_netlify_functions_are_outside_publish_directory(self):
        config = (ROOT / 'netlify.toml').read_text(encoding='utf-8')
        self.assertIn('publish = "public"', config)
        self.assertIn('directory = "netlify/functions"', config)
        self.assertIn('from = "/admin"', config)

    def test_api_uses_blobs_and_signed_server_side_password(self):
        api = (ROOT / 'netlify/functions/api.mjs').read_text(encoding='utf-8')
        self.assertIn('getStore', api)
        self.assertIn('consistency: "strong"', api)
        self.assertIn('process.env.ADMIN_PASSWORD', api)
        self.assertIn('createHmac', api)
        self.assertIn('HttpOnly', api)
        self.assertIn('SameSite=Strict', api)

    def test_song_schema_and_admin_features_are_present(self):
        api = (ROOT / 'netlify/functions/api.mjs').read_text(encoding='utf-8')
        for field in ('customStart', 'customEnd', 'isActive', 'wins'):
            self.assertIn(field, api)
        admin = (ROOT / 'public/admin.html').read_text(encoding='utf-8')
        for feature in ('Testar intervalo', 'Importar JSON', 'Exportar JSON', 'Com intervalo definido'):
            self.assertIn(feature, admin)

    def test_seed_contains_the_original_catalogue(self):
        songs = json.loads((ROOT / 'public/data/songs.json').read_text(encoding='utf-8'))
        self.assertEqual(len(songs), 1690)
        seed = (ROOT / 'netlify/functions/catalog-seed.mjs').read_text(encoding='utf-8')
        self.assertIn('export const catalogSeed', seed)

    def test_frontend_uses_cloud_catalog_and_custom_ranges(self):
        app = (ROOT / 'public/app.js').read_text(encoding='utf-8')
        self.assertIn("fetch('/api/songs'", app)
        self.assertIn("fetch('/api/win'", app)
        self.assertIn('song.customStart', app)
        self.assertIn('song.customEnd', app)
        self.assertIn('song.isActive!==false', app)

if __name__ == '__main__':
    unittest.main()
