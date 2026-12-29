"""The free Render deployment: render.yaml and the Dockerfile stay free, keyless and on Render's port."""
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BLUEPRINT = (ROOT / "render.yaml").read_text(encoding="utf-8")
SETTINGS = "\n".join(l for l in BLUEPRINT.splitlines() if not l.lstrip().startswith("#"))
DOCKERFILE = (ROOT / "Dockerfile").read_text(encoding="utf-8")


def setting(key: str) -> str:
    m = re.search(rf"^\s*-?\s*{key}:\s*(\S+)\s*$", BLUEPRINT, re.M)
    assert m, key
    return m.group(1)


def env_vars() -> dict[str, str]:
    pairs = re.findall(r"-\s*key:\s*(\S+)\s*\n\s*value:\s*\"?([^\"\n]*)\"?", BLUEPRINT)
    return dict(pairs)


def test_one_free_docker_web_service():
    assert BLUEPRINT.count("- type:") == 1
    assert setting("type") == "web"
    assert setting("runtime") == "docker"
    assert setting("plan") == "free"
    assert (ROOT / setting("dockerfilePath")).is_file()
    assert setting("autoDeployTrigger") == "commit"


def test_health_check_is_the_real_health_route():
    assert setting("healthCheckPath") == "/api/health"
    assert '@app.get("/api/health")' in (ROOT / "regional_content" / "server.py").read_text(encoding="utf-8")


def test_public_settings_and_no_server_key():
    env = env_vars()
    assert env == {"LIPI_PUBLIC": "1", "LIPI_MAX_PROJECTS": "300", "USE_SERVER_KEY": "0"}
    assert "ANTHROPIC_API_KEY" not in SETTINGS
    assert "sk-ant" not in BLUEPRINT


def test_image_listens_on_render_port_as_non_root():
    assert "${PORT:-7860}" in DOCKERFILE
    assert re.search(r"^USER user$", DOCKERFILE, re.M)
    assert "ANTHROPIC_API_KEY" not in DOCKERFILE


def test_no_hugging_face_leftovers():
    assert not (ROOT / "hf-space").exists()
    assert not (ROOT / ".github" / "workflows" / "deploy-hf-space.yml").exists()
