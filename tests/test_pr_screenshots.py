"""Exercise the company pr-screenshots skill: installer with a disposable home, and the CLI's pure helpers."""
import importlib.util
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
TOOL = ROOT / 'work/pr-screenshots'
SKILL = TOOL / 'skill'


def load_cli():
    spec = importlib.util.spec_from_file_location('pr_shots', SKILL / 'scripts/pr_shots.py')
    module = importlib.util.module_from_spec(spec)
    sys.dont_write_bytecode = True
    spec.loader.exec_module(module)
    return module


class InstallTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.home = Path(self.tmp.name)
        self.state = self.home / '.config/dotfiles'
        self.dest = self.home / '.claude/skills/pr-screenshots'
        env = {k: v for k, v in os.environ.items() if k != 'CLAUDE_CONFIG_DIR'}
        self.env = dict(env, HOME=str(self.home), XDG_CONFIG_HOME=str(self.home / '.config'))

    def install(self, profile=None):
        if profile:
            self.state.mkdir(parents=True, exist_ok=True)
            (self.state / 'profile').write_text(profile + '\n')
        return subprocess.run(['bash', str(TOOL / 'install.sh')], env=self.env, capture_output=True, text=True)

    def test_refuses_without_work_profile(self):
        for profile in (None, 'personal'):
            with self.subTest(profile=profile):
                result = self.install(profile)
                self.assertEqual(result.returncode, 1)
                self.assertIn('会社用 profile 専用', result.stderr)
                self.assertFalse(self.dest.exists() or self.dest.is_symlink())

    def test_links_skill_for_work_profiles(self):
        for profile in ('work', 'work/laptop'):
            with self.subTest(profile=profile):
                result = self.install(profile)
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertTrue(self.dest.is_symlink())
                self.assertEqual(self.dest.resolve(), SKILL.resolve())
                self.assertTrue((self.dest / 'SKILL.md').is_file())
                self.assertIn('extension', result.stdout)

    def test_retires_existing_directory_and_is_idempotent(self):
        self.dest.mkdir(parents=True)
        (self.dest / 'SKILL.md').write_text('old copy')
        self.assertEqual(self.install('work').returncode, 0)
        retired = list(self.state.glob('pr-screenshots-retired.*'))
        self.assertEqual(len(retired), 1)
        self.assertEqual((retired[0] / 'SKILL.md').read_text(), 'old copy')
        self.assertTrue(self.dest.is_symlink())

        self.assertEqual(self.install('work').returncode, 0)
        self.assertEqual(len(list(self.state.glob('pr-screenshots-retired.*'))), 1)
        self.assertEqual(self.dest.resolve(), SKILL.resolve())


class CliTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.cli = load_cli()

    def test_block_is_inserted_before_signature_then_replaced(self):
        cli = self.cli
        first = cli.insert_block('body\n\n🤖 Generated with [Claude Code](x)',
                                 cli.build_block([{'caption': 'A', 'url': 'https://example.test/1'}]))
        self.assertLess(first.index(cli.START), first.index('🤖'))
        second = cli.insert_block(first, cli.build_block([{'caption': 'B', 'url': 'https://example.test/2'}]))
        self.assertEqual(second.count(cli.START), 1)
        self.assertIn('https://example.test/2', second)
        self.assertNotIn('https://example.test/1', second)

    def test_block_is_appended_without_signature(self):
        cli = self.cli
        body = cli.insert_block('body', cli.build_block([]))
        self.assertTrue(body.startswith('body\n\n## '))
        self.assertTrue(body.rstrip().endswith(cli.END))

    def test_default_caption_drops_order_prefix(self):
        self.assertEqual(self.cli.default_caption('01_select_source.png'), 'select source')
        self.assertEqual(self.cli.default_caption('detail-page.png'), 'detail page')

    def test_extension_build_matches_background(self):
        source = (SKILL / 'extension/background.js').read_text()
        self.assertEqual(self.cli.extension_build(), re.search(r"const BUILD = '([^']+)'", source).group(1))


class ExtensionTests(unittest.TestCase):
    def test_manifest_is_valid_and_scoped(self):
        manifest = json.loads((SKILL / 'extension/manifest.json').read_text())
        self.assertEqual(manifest['manifest_version'], 3)
        self.assertEqual(set(manifest['host_permissions']), {'http://127.0.0.1:47321/*', 'https://github.com/*'})
        for name in ('background.js', 'content.js'):
            self.assertTrue((SKILL / 'extension' / name).is_file())


if __name__ == '__main__':
    unittest.main()
