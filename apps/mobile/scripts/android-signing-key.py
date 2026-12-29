"""Makes the Android signing key from one password, always the same key for the same password.

Android only installs an update over an existing app when both are signed with the same key. Instead of a key file
someone has to keep safe, the key is computed from the ANDROID_SIGNING_PASSWORD secret: same password, same key,
on every build. Usage: python android-signing-key.py OUT.p12   (password in the ANDROID_SIGNING_PASSWORD variable)
"""
import datetime, hashlib, os, sys
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.serialization import pkcs12
from cryptography.x509.oid import NameOID

password = os.environ.get("ANDROID_SIGNING_PASSWORD", "")
if len(password) < 16:
    sys.exit("ANDROID_SIGNING_PASSWORD must have at least 16 characters.")
# A slow, salted hash of the password gives the private key (a number on the P-256 curve).
seed = hashlib.scrypt(password.encode(), salt=b"ro.unret.app android signing v1", n=2**15, r=8, p=1, maxmem=2**26, dklen=48)
order = 0xFFFFFFFF00000000FFFFFFFFFFFFFFFFBCE6FAADA7179E84F3B9CAC2FC632551
key = ec.derive_private_key(int.from_bytes(seed, "big") % (order - 1) + 1, ec.SECP256R1())
name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "UNRET"), x509.NameAttribute(NameOID.COUNTRY_NAME, "RO")])
# Fixed dates and serial plus deterministic signing: the certificate is identical byte for byte on every build.
cert = (x509.CertificateBuilder().subject_name(name).issuer_name(name).public_key(key.public_key())
        .serial_number(int.from_bytes(hashlib.sha256(seed).digest()[:16], "big") >> 1)
        .not_valid_before(datetime.datetime(2026, 1, 1, tzinfo=datetime.timezone.utc))
        .not_valid_after(datetime.datetime(2076, 1, 1, tzinfo=datetime.timezone.utc))
        .sign(key, hashes.SHA256(), ecdsa_deterministic=True))
store_pass = hashlib.sha256(seed + b"store").hexdigest()
with open(sys.argv[1], "wb") as f:
    f.write(pkcs12.serialize_key_and_certificates(b"unret", key, cert, None,
                                                  serialization.BestAvailableEncryption(store_pass.encode())))
# Values for the build, read by the workflow.
print(f"store_password={store_pass}")
print(f"cert_sha256={cert.fingerprint(hashes.SHA256()).hex()}")
