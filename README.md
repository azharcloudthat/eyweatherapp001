# Weather Dashboard

A Flask app that shows weather using the free [Open-Meteo](https://open-meteo.com/) APIs (no API key needed).

## Run locally

```bash
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python app.py   # http://127.0.0.1:5000
```

## Deploy to Azure App Service

Prerequisites: an Azure subscription and the [Azure CLI](https://learn.microsoft.com/cli/azure/install-azure-cli).

### Option 1: Azure CLI (quickest)

```bash
az login

# Choose a globally unique app name
APP_NAME=<your-unique-app-name>
RG=weather-rg
LOCATION=eastus

az group create --name $RG --location $LOCATION

# Creates the plan + web app and deploys the current folder
az webapp up \
  --name $APP_NAME \
  --resource-group $RG \
  --location $LOCATION \
  --runtime "PYTHON:3.12" \
  --sku B1

# Use gunicorn as the production server
az webapp config set \
  --resource-group $RG --name $APP_NAME \
  --startup-file "gunicorn --bind=0.0.0.0 --timeout 600 app:app"
```

Browse to `https://<your-unique-app-name>.azurewebsites.net`.

### Option 2: GitHub Actions / Azure Portal

1. In the Azure Portal, create a **Web App** with Publish = *Code*, Runtime stack = *Python 3.12*, OS = *Linux*.
2. Under **Settings > Configuration > Stack settings**, set the **Startup Command** to
   `gunicorn --bind=0.0.0.0 --timeout 600 app:app`.
3. Under **Deployment Center**, select **GitHub**, authorize, and choose this repository and branch.
   Azure generates a workflow that builds and deploys on every push.

### Notes

- `requirements.txt` is installed automatically during deployment (Oryx build is enabled by default for Python).
- `app:app` refers to the `app` Flask object in `app.py`.
- The app only needs outbound HTTPS access to `open-meteo.com`.
- Check logs with `az webapp log tail --name $APP_NAME --resource-group $RG`.
- Clean up with `az group delete --name $RG`.
