# AWS RDS PostgreSQL CA Bundle Mount Directory

This directory is mounted **read-only** into PostgreSQL-connected containers (`migrate`, `web`, `reservation-worker`, `ops`) at `/etc/ssl/rds` by `compose.prod.yml`.

## Local PostgreSQL (`postgres:16-alpine`)

- No `.pem` file is required in this directory when connecting to local Compose `postgres:5432` or host `127.0.0.1:5433`.
- Keep `.pem` files untracked in Git (blocked automatically by `.gitignore`, `.dockerignore`, and CI secret/key hygiene checks).

## AWS RDS Production Deployment (`DATABASE_SSL_MODE=verify-full`)

1. Review the authoritative AWS RDS SSL/TLS documentation before fetching any certificate bundle:
   - AWS RDS SSL/TLS User Guide: <https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/UsingWithRDS.SSL.html>
   - Regional & Global Certificate Bundles: <https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/UsingWithRDS.SSL.html#UsingWithRDS.SSL.CertificatesAllRegions>
2. Download the official AWS RDS global certificate bundle over HTTPS directly from the AWS PKI Truststore endpoint:
   ```bash
   curl -fsSL https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem \
     -o certs/rds/aws-rds-global-bundle.pem
   ```
3. Inspect the downloaded X.509 certificates and record a local integrity digest if needed (note: a locally computed `sha256sum` records file state for host audit/drift detection only and **does not** independently authenticate the download unless compared against an authoritative checksum out-of-band):
   ```bash
   openssl crl2pkcs7 -nocrl -certfile certs/rds/aws-rds-global-bundle.pem | openssl pkcs7 -print_certs -noout
   sha256sum certs/rds/aws-rds-global-bundle.pem
   ```
4. Restrict host permissions cleanly before mounting:
   ```bash
   chmod 0444 certs/rds/aws-rds-global-bundle.pem
   ```
5. Ensure container environment sets:
   - `DATABASE_SSL_MODE=verify-full`
   - `DATABASE_SSL_CA_PATH=/etc/ssl/rds/aws-rds-global-bundle.pem`
   - `DATABASE_URL=postgresql://<user>:<pass>@<rds-endpoint>:5432/<db>?schema=public&sslmode=verify-full&sslrootcert=/etc/ssl/rds/aws-rds-global-bundle.pem`
     (`prisma.config.ts` also appends `sslmode=verify-full` and `sslrootcert` automatically for `prisma migrate deploy` when `DATABASE_SSL_CA_PATH` is set.)
