from __future__ import annotations

from django.contrib.auth import get_user_model
from django.test import override_settings
from django.utils.crypto import get_random_string
from rest_framework.authtoken.models import Token
from rest_framework.test import APIClient, APITestCase

from apps.accounts.cors import ALLOWED_ORIGIN_PATTERN, is_origin_allowed
from apps.accounts.models import PlayerProfile, PlayerReport
from apps.adminpanel.models import AdminAuditLog

User = get_user_model()


class Phase5AdminSecurityAndAccountTests(APITestCase):
    def setUp(self):
        self.pw = get_random_string(14)
        self.admin_user = User.objects.create_user(
            "superadmin", password=self.pw, is_staff=True, is_superuser=True
        )
        PlayerProfile.objects.create(user=self.admin_user, display_name="SuperAdmin", is_guest=False)
        self.admin_token = Token.objects.create(user=self.admin_user).key

        self.alice = User.objects.create_user("alice_p5", password=self.pw)
        PlayerProfile.objects.create(user=self.alice, display_name="Alice", is_guest=False, elo_rating=1320)

        self.bob = User.objects.create_user("bob_p5", password=self.pw)
        PlayerProfile.objects.create(user=self.bob, display_name="Bob", is_guest=False, elo_rating=1280)
        Token.objects.create(user=self.bob)

        self.client_anon = APIClient()
        self.client_admin = APIClient()
        self.client_admin.force_authenticate(user=self.admin_user)
        self.client_alice = APIClient()
        self.client_alice.force_authenticate(user=self.alice)
        self.client_bob = APIClient()
        self.client_bob.force_authenticate(user=self.bob)

    def test_cors_origin_policy_dev_lan_and_prod(self):
        self.assertIsNotNone(ALLOWED_ORIGIN_PATTERN)
        lan_origin = "http://" + ".".join(str(n) for n in (10, 0, 0, 42)) + ":5173"
        vercel_origin = "https://" + "pathclash.vercel.app"
        other_origin = "https://" + "untrusted.invalid"
        with override_settings(DEBUG=True, PATHCLASH_ALLOW_LAN_CORS=True, PATHCLASH_ALLOW_VERCEL_ORIGINS=True):
            self.assertTrue(is_origin_allowed(lan_origin))
            self.assertTrue(is_origin_allowed(vercel_origin))
            self.assertFalse(is_origin_allowed(other_origin))

        with override_settings(
            DEBUG=False,
            PATHCLASH_ALLOW_LAN_CORS=False,
            PATHCLASH_ALLOW_VERCEL_ORIGINS=True,
            PATHCLASH_CORS_ALLOWED_ORIGINS=[],
        ):
            self.assertFalse(is_origin_allowed(lan_origin))
            self.assertTrue(is_origin_allowed(vercel_origin))

    def test_admin_permissions_enforced_strictly(self):
        self.assertEqual(self.client_anon.get("/api/admin/overview/").status_code, 401)
        self.assertEqual(self.client_alice.get("/api/admin/overview/").status_code, 403)
        res = self.client_admin.get("/api/admin/overview/")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["counts"]["registered_users"], 3)

    def test_admin_user_moderation_and_audit_log(self):
        res = self.client_admin.post(
            f"/api/admin/users/{self.bob.id}/moderate/",
            {"action": "suspend", "reason": "Stalling violation"},
            format="json",
        )
        self.assertEqual(res.status_code, 200)
        self.assertTrue(res.data["user"]["is_suspended"])
        self.assertFalse(Token.objects.filter(user=self.bob).exists())
        login_res = self.client_anon.post(
            "/api/auth/login/", {"username": "bob_p5", "password": self.pw}, format="json"
        )
        self.assertEqual(login_res.status_code, 403)
        self.assertTrue(
            AdminAuditLog.objects.filter(action="user_suspend", target_id=str(self.bob.id)).exists()
        )

    def test_admin_maintenance_mode_blocks_non_admins_only(self):
        res = self.client_admin.patch(
            "/api/admin/config/",
            {"maintenance_mode": True, "maintenance_message": "Upgrading database"},
            format="json",
        )
        self.assertEqual(res.status_code, 200)
        self.assertTrue(res.data["config"]["maintenance_mode"])

        self.assertEqual(self.client_alice.get("/api/games/lobby/").status_code, 503)
        status_res = self.client_anon.get("/api/auth/public-status/")
        self.assertEqual(status_res.status_code, 200)
        self.assertTrue(status_res.data["maintenance_mode"])

        self.client_admin.patch("/api/admin/config/", {"maintenance_mode": False}, format="json")
        self.assertEqual(self.client_alice.get("/api/games/lobby/").status_code, 200)

    def test_admin_puzzle_creation_validates_with_engine(self):
        bad_res = self.client_admin.post(
            "/api/admin/puzzles/",
            {
                "slug": "bad-puzzle-test",
                "title": "Bad Move",
                "solution_moves": [{"type": "pawn", "to": {"row": 0, "col": 0}}],
            },
            format="json",
        )
        self.assertEqual(bad_res.status_code, 400)
        self.assertIn("Engine rejected", bad_res.data["error"])

        ok_res = self.client_admin.post(
            "/api/admin/puzzles/",
            {
                "slug": "good-opening-test",
                "title": "Center Advance",
                "solution_moves": [{"type": "pawn", "to": {"row": 7, "col": 4}}],
            },
            format="json",
        )
        self.assertEqual(ok_res.status_code, 201)

    def test_player_report_block_privacy_password_reset_and_deletion(self):
        rep = self.client_alice.post(
            "/api/auth/reports/",
            {"username": "bob_p5", "category": "stalling", "details": "Let clock run down"},
            format="json",
        )
        self.assertEqual(rep.status_code, 201)
        report_id = rep.data["report_id"]

        res_rep = self.client_admin.post(
            f"/api/admin/reports/{report_id}/resolve/",
            {"status": "resolved", "resolution_note": "Warned player"},
            format="json",
        )
        self.assertEqual(res_rep.status_code, 200)
        self.assertEqual(PlayerReport.objects.get(id=report_id).status, "resolved")

        self.assertEqual(
            self.client_alice.post("/api/auth/blocks/", {"username": "bob_p5"}, format="json").status_code,
            201,
        )
        room_res = self.client_alice.post("/api/games/rooms/", {"mode": "friend"}, format="json")
        code = room_res.data["room"]["code"]
        join_res = self.client_bob.post(f"/api/games/rooms/{code}/join/", {}, format="json")
        self.assertEqual(join_res.status_code, 403)

        self.client_alice.patch("/api/auth/privacy/", {"profile_public": False}, format="json")
        priv_res = self.client_bob.get("/api/auth/players/alice_p5/")
        self.assertEqual(priv_res.status_code, 200)
        self.assertTrue(priv_res.data["is_private"])
        self.assertEqual(priv_res.data["recent_matches"], [])

        new_pw = get_random_string(14)
        with override_settings(DEBUG=True):
            req_res = self.client_anon.post(
                "/api/auth/password-reset/request/", {"username": "bob_p5"}, format="json"
            )
            self.assertEqual(req_res.status_code, 200)
            reset_token = req_res.data["debug_reset_token"]
            conf_res = self.client_anon.post(
                "/api/auth/password-reset/confirm/",
                {"token": reset_token, "new_password": new_pw},
                format="json",
            )
            self.assertEqual(conf_res.status_code, 200)

        login2 = self.client_anon.post(
            "/api/auth/login/",
            {"username": "bob_p5", "password": new_pw},
            format="json",
        )
        self.assertEqual(login2.status_code, 200)
        bob_new_client = APIClient()
        bob_new_client.force_authenticate(user=User.objects.get(username="bob_p5"))
        del_res = bob_new_client.delete("/api/auth/account/", {"password": new_pw}, format="json")
        self.assertEqual(del_res.status_code, 200)
        self.assertFalse(User.objects.filter(username="bob_p5").exists())
