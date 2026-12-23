Below is a **runnable starter**, not a claim that a container is a secure boundary against deliberately hostile code. It wires together passkey-based sign-in at an identity provider, OAuth access-token validation in Python, and a **fixed, harmless Python smoke test** in a restricted rootless Podman container.

I’m deliberately **not** making an API that accepts and runs arbitrary submitted code yet. For that, the execution backend should be a disposable VM on a separate worker. This starter gets the identity, authorization, and control-plane seams in place first.

## 1. What you’ll build

```text
YubiKey/Nitrokey passkey
        ↓
Keycloak login via OAuth device flow
        ↓ short-lived access token
Python API on the Pi ── validates token and role
        ↓
Rootless Podman ── runs one fixed smoke test, no network
```

The passkey authenticates you to Keycloak; the OAuth access token carries authorization; Python checks that token; Podman runs the fixed test. Keycloak supports passwordless WebAuthn/passkey authentication, including a policy requiring user verification. Its device-authorization grant is suitable for a terminal client that opens a browser for sign-in. <citation src="23,25,33"></citation>

**Important boundary:** this Podman example still shares the Pi’s Linux kernel. Rootless execution and container restrictions are useful, but they do not make it equivalent to a VM. <citation src="2,4"></citation>

## 2. Configure Keycloak

Use a Keycloak instance reachable by **both** the Pi and your workstation. Configure HTTPS with a certificate both trust. The issuer URL must be identical in both places; for example:

```text
https://id.example/realms/sandbox
```

Create a realm named `sandbox`, then:

1. **Set up passkeys.** Enable passwordless WebAuthn/passkey authentication for the realm. Require user verification and discoverable credentials. Enroll a passkey on your YubiKey or Nitrokey and enroll a separately stored backup key. Exact support depends on the key model and firmware. Keycloak’s passwordless WebAuthn policy supports these user-verification requirements. <citation src="23,25"></citation>
2. **Create a user** for your administrator.
3. **Create a realm role** named `sandbox-runner` and assign it to that user. Keycloak can include assigned roles in access-token claims; the API below checks this role. <citation src="26"></citation>
4. **Create an OIDC client** named `sandbox-cli`. Make it a public client, enable the OAuth 2.0 Device Authorization Grant, and leave password/direct-access grants disabled. The client code below obtains the device and token endpoints from OIDC discovery rather than hard-coding them. <citation src="33"></citation>
5. **Add the API audience.** On the `sandbox-cli` client’s dedicated scope, add an Audience mapper with custom audience `sandbox-api`. Enable it for the **access token**, not the ID token. The API validates that audience so a token intended for some other service is rejected. <citation src="7"></citation>
6. **Check the resulting access token** in Keycloak’s token evaluation/debugging tools: it should contain `sandbox-api` in `aud`, `sandbox-runner` in `realm_access.roles`, and `sandbox-cli` in `azp`.

Don’t treat the ID token as an API access token. The API code below accepts only a correctly signed access token with the expected issuer, audience, authorized party, and role.

## 3. Create the starter files

On the Pi, make a project directory. On the workstation, keep a copy of `client.py` and the same `requirements.txt`.

```bash
mkdir -p ~/sandbox-starter
cd ~/sandbox-starter
```

Create `requirements.txt`:

```text
fastapi
uvicorn[standard]
PyJWT[crypto]
requests
python-dotenv
```

Create `.env` on the **Pi**:

```dotenv
OIDC_ISSUER=https://id.example/realms/sandbox
OIDC_CLIENT_ID=sandbox-cli
OIDC_API_AUDIENCE=sandbox-api
SANDBOX_IMAGE=docker.io/library/python:3.12-alpine@sha256:REPLACE_WITH_REAL_DIGEST
```

Replace the issuer with your actual Keycloak issuer. Don’t commit `.env` to source control. PyJWT’s verification below pins the accepted signing algorithm in configuration rather than trusting the algorithm named inside an incoming token. <citation src="11"></citation>

Create `app.py`:

```python
import logging
import os
import re
import subprocess

import jwt
import requests
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jwt import PyJWKClient
from jwt.exceptions import PyJWKClientError
from pydantic import BaseModel
from typing import Literal


load_dotenv()

logging.basicConfig(level=logging.INFO)
log = logging.getLogger("sandbox-api")

ISSUER = os.environ["OIDC_ISSUER"].rstrip("/")
CLIENT_ID = os.environ["OIDC_CLIENT_ID"]
API_AUDIENCE = os.environ["OIDC_API_AUDIENCE"]
SANDBOX_IMAGE = os.environ["SANDBOX_IMAGE"]

# Match this to the signing algorithm configured for your Keycloak realm.
# Do not derive the accepted algorithm from the incoming token.
JWT_ALGORITHM = "RS256"

if not re.fullmatch(r".+@sha256:[0-9a-f]{64}", SANDBOX_IMAGE):
    raise RuntimeError(
        "SANDBOX_IMAGE must be pinned to an image digest, "
        "for example repository/image@sha256:<64 hex characters>"
    )

discovery_url = f"{ISSUER}/.well-known/openid-configuration"
discovery_response = requests.get(discovery_url, timeout=10)
discovery_response.raise_for_status()
discovery = discovery_response.json()

if discovery.get("issuer", "").rstrip("/") != ISSUER:
    raise RuntimeError("OIDC discovery issuer does not match OIDC_ISSUER")

jwks = PyJWKClient(discovery["jwks_uri"], cache_keys=True, timeout=10)

app = FastAPI(title="Sandbox Control API")
bearer = HTTPBearer(auto_error=False)


class JobRequest(BaseModel):
    # Deliberately limited to one fixed, harmless job in this starter.
    kind: Literal["python-smoke"]


def require_operator(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer),
) -> dict:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(
            status_code=401,
            detail="Bearer access token required",
            headers={"WWW-Authenticate": "Bearer"},
        )

    token = credentials.credentials

    try:
        signing_key = jwks.get_signing_key_from_jwt(token)
        claims = jwt.decode(
            token,
            signing_key.key,
            algorithms=[JWT_ALGORITHM],
            audience=API_AUDIENCE,
            issuer=ISSUER,
            options={
                "require": ["exp", "iat", "iss", "sub", "aud"],
            },
        )
    except (jwt.PyJWTError, PyJWKClientError, requests.RequestException):
        raise HTTPException(
            status_code=401,
            detail="Invalid or unverifiable access token",
            headers={"WWW-Authenticate": "Bearer"},
        )

    # The token must have been issued to this client, not merely have a
    # matching-looking user identity.
    if claims.get("azp") != CLIENT_ID:
        raise HTTPException(status_code=403, detail="Unexpected token client")

    roles = claims.get("realm_access", {}).get("roles", [])
    if "sandbox-runner" not in roles:
        raise HTTPException(status_code=403, detail="Missing sandbox-runner role")

    return claims


@app.get("/healthz")
def healthz():
    return {"status": "ok"}


@app.post("/jobs")
def run_job(
    request: JobRequest,
    claims: dict = Depends(require_operator),
):
    # The request selects only a fixed built-in job. It cannot supply a shell
    # command, Python source, image name, mount, or network setting.
    if request.kind != "python-smoke":
        raise HTTPException(status_code=400, detail="Unsupported job kind")

    command = [
        "podman", "run", "--rm",
        "--pull=never",
        "--network=none",
        "--read-only",
        "--cap-drop=ALL",
        "--security-opt=no-new-privileges",
        "--pids-limit=32",
        "--memory=128m",
        "--cpus=0.5",
        "--tmpfs=/tmp:rw,noexec,nosuid,nodev,size=8m,mode=1777",
        "--http-proxy=false",
        "--user=65534:65534",
        SANDBOX_IMAGE,
        "python", "-I", "-c",
        "import platform; print(platform.python_version())",
    ]

    try:
        result = subprocess.run(
            command,
            stdin=subprocess.DEVNULL,
            capture_output=True,
            text=True,
            timeout=20,
            check=False,
            shell=False,
        )
    except subprocess.TimeoutExpired:
        raise HTTPException(status_code=504, detail="Sandbox job timed out")
    except FileNotFoundError:
        raise HTTPException(status_code=503, detail="Podman is not installed")

    if result.returncode != 0:
        # Keep the API response generic; detailed diagnostics stay in the
        # service log. Do not log or return bearer tokens.
        log.error("Podman job failed: %s", result.stderr[:1000])
        raise HTTPException(status_code=502, detail="Sandbox job failed")

    return {
        "job": request.kind,
        "python_version": result.stdout.strip(),
        "submitted_by": claims["sub"],
    }
```

This code validates the access-token signature, issuer, audience, expiration, authorized party, and role. That audience check is important: access tokens are intended for the services named in their audience claim, and a service should reject tokens not meant for it. <citation src="11,7"></citation>

Create `client.py` on your **workstation**. It uses the OAuth device flow, asks Keycloak for an access token, and sends the fixed smoke-test request. It keeps the token in memory and doesn’t print or save it.

```python
import os
import sys
import time
import webbrowser

import requests
from dotenv import load_dotenv


load_dotenv()

ISSUER = os.environ["OIDC_ISSUER"].rstrip("/")
CLIENT_ID = os.environ["OIDC_CLIENT_ID"]
API_URL = os.environ.get("API_URL", "http://127.0.0.1:8000").rstrip("/")

http = requests.Session()
http.headers.update({"User-Agent": "sandbox-starter/0.1"})

discovery_response = http.get(
    f"{ISSUER}/.well-known/openid-configuration",
    timeout=10,
)
discovery_response.raise_for_status()
metadata = discovery_response.json()

device_endpoint = metadata.get("device_authorization_endpoint")
token_endpoint = metadata.get("token_endpoint")

if not device_endpoint or not token_endpoint:
    raise SystemExit("OIDC provider does not advertise device authorization")

device_response = http.post(
    device_endpoint,
    data={
        "client_id": CLIENT_ID,
        "scope": "openid",
    },
    timeout=10,
)
device_response.raise_for_status()
device = device_response.json()

verification_url = device.get("verification_uri_complete") or device["verification_uri"]
print(f"Open this sign-in page: {verification_url}", file=sys.stderr)

if device.get("user_code"):
    print(f"Enter this code if requested: {device['user_code']}", file=sys.stderr)

try:
    webbrowser.open(verification_url)
except Exception:
    pass

interval = max(1, int(device.get("interval", 5)))
deadline = time.monotonic() + int(device.get("expires_in", 600))
access_token = None

while time.monotonic() < deadline:
    time.sleep(interval)

    response = http.post(
        token_endpoint,
        data={
            "grant_type": "urn:ietf:params:oauth:grant-type:device_code",
            "device_code": device["device_code"],
            "client_id": CLIENT_ID,
        },
        timeout=10,
    )

    body = response.json()

    if response.ok and body.get("access_token"):
        access_token = body["access_token"]
        break

    error = body.get("error")
    if error == "authorization_pending":
        continue
    if error == "slow_down":
        interval += 5
        continue
    if error in {"access_denied", "expired_token"}:
        raise SystemExit(f"Sign-in was not completed: {error}")

    raise SystemExit(f"Token request failed: {error or response.status_code}")

if not access_token:
    raise SystemExit("Device authorization expired")

job_response = http.post(
    f"{API_URL}/jobs",
    headers={"Authorization": f"Bearer {access_token}"},
    json={"kind": "python-smoke"},
    timeout=30,
)

if not job_response.ok:
    raise SystemExit(
        f"API returned {job_response.status_code}: {job_response.text}"
    )

print(job_response.json())
```

## 4. Install dependencies and pin the container image

On the Pi, install Podman and Python’s virtual-environment support, then install the app’s dependencies as a **non-root user**:

```bash
sudo apt update
sudo apt install -y podman python3-venv

cd ~/sandbox-starter
python3 -m venv .venv
. .venv/bin/activate
pip install -r requirements.txt
```

Rootless Podman needs subordinate UID/GID ranges for the account running it. Check that they exist, and use **non-overlapping ranges** if you need to add them. <citation src="2"></citation>

```bash
grep "$USER" /etc/subuid /etc/subgid
podman info --format '{{.Host.Security.Rootless}}'
```

The last command should print `true`. Don’t run the API with `sudo`. For a long-running setup, use a dedicated Unix account with no sudo rights and its own rootless Podman configuration.

Pull the Python image on the Pi, then inspect its repository digest:

```bash
podman pull docker.io/library/python:3.12-alpine
podman image inspect \
  --format '{{range .RepoDigests}}{{println .}}{{end}}' \
  docker.io/library/python:3.12-alpine
```

Copy a returned value like `docker.io/library/python@sha256:...` into `SANDBOX_IMAGE` in the Pi’s `.env`. Pinning by digest means the API won’t silently run a different image just because a tag changed. `--pull=never` also prevents the job from reaching out to a registry when it runs.

## 5. Start it and run the example

On the Pi, start the API bound only to loopback:

```bash
cd ~/sandbox-starter
. .venv/bin/activate
uvicorn app:app --host 127.0.0.1 --port 8000
```

From your workstation, open an SSH tunnel in another terminal:

```bash
ssh -N -L 8000:127.0.0.1:8000 piadmin@pi-sandbox.local
```

On the workstation, set the same OIDC issuer and client ID in a local `.env` beside `client.py`:

```dotenv
OIDC_ISSUER=https://id.example/realms/sandbox
OIDC_CLIENT_ID=sandbox-cli
API_URL=http://127.0.0.1:8000
```

Install the dependencies and run the client:

```bash
python3 -m venv .venv
. .venv/bin/activate
pip install -r requirements.txt
python client.py
```

The browser should open Keycloak. Sign in with the enrolled passkey; after approval, the client should receive a short-lived access token and print a response containing the Python version. The token is used only in memory by the client and is not passed into the container.

If you get `401`, check the issuer, signing algorithm, audience, and that you are using an **access token**, not an ID token. If you get `403`, check `azp` and that the user’s access token contains the `sandbox-runner` realm role.

## 6. Where the other hardware fits

- **YubiKey/Nitrokey:** Enroll compatible passkeys in Keycloak. Enroll a second, separate key for recovery and test it. If you want two-person approval, configure two distinct users to approve the same job; two keys that both log into one account are just alternate credentials.
- **OnlyKey:** Use it only if your particular model and firmware support the passkey behavior you intend to require, including user verification where needed.
- **ZYMKEY 4i:** Keep it on the Pi/controller side. It is not passed into Podman or guest workloads. This starter does not call ZYMKEY APIs; the next integration should be a small, separate host-side key broker with narrowly defined operations—not direct access from job code.

**Before moving from this smoke test to arbitrary Python**, replace `run_job()` with a VM-backed worker design. Keep the API and authorization checks, but have them submit an approved job request to that worker. Do not add a `source_code` field to this endpoint and execute it in the container: that would turn the starter into a shared-kernel code-execution service. Rootless Podman’s restrictions help reduce exposure, but they do not change that boundary. <citation src="2,4"></citation>
