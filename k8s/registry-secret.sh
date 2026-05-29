#!/usr/bin/env bash
# Usage: ./registry-secret.sh <username> <password>
# Creates the gitlab-registry imagePullSecret in both prod and preprod namespaces.

set -euo pipefail

REGISTRY="172.16.248.240:5050"
SECRET_NAME="gitlab-registry"

if [ $# -ne 2 ]; then
  echo "Usage: $0 <username> <password>" >&2
  exit 1
fi

USERNAME="$1"
PASSWORD="$2"

for NAMESPACE in prod preprod; do
  echo "Creating/updating secret '${SECRET_NAME}' in namespace '${NAMESPACE}'..."

  # Delete existing secret if present (ignore error if it does not exist)
  kubectl delete secret "${SECRET_NAME}" \
    --namespace="${NAMESPACE}" \
    --ignore-not-found=true

  kubectl create secret docker-registry "${SECRET_NAME}" \
    --namespace="${NAMESPACE}" \
    --docker-server="${REGISTRY}" \
    --docker-username="${USERNAME}" \
    --docker-password="${PASSWORD}"

  echo "Secret '${SECRET_NAME}' created in namespace '${NAMESPACE}'."
done

echo "Done."
