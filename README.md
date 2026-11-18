<div align="center">
  <img src="assets/logo.svg" width="120" height="120" alt="LBtech IoT Platform Logo" />
  <h1>LBtech IoT Cloud Platform</h1>
  <p><strong>Multi-tenant Educational IoT Infrastructure, Automated Container Provisioning, and Unified Telemetry Gateway</strong></p>

  <p>
    <a href="https://github.com/PichyyyNews/LBtech-IoT-Platform"><img src="https://img.shields.io/badge/Status-Production%20Ready-2ea44f?style=flat-square" alt="Status" /></a>
    <a href="https://react.dev/"><img src="https://img.shields.io/badge/React_19-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React" /></a>
    <a href="https://nodejs.org/"><img src="https://img.shields.io/badge/Node.js-5FA04E?style=flat-square&logo=nodedotjs&logoColor=white" alt="Node.js" /></a>
    <a href="https://www.typescriptlang.org/"><img src="https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" /></a>
    <a href="https://tailwindcss.com/"><img src="https://img.shields.io/badge/Tailwind_CSS_v4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white" alt="Tailwind CSS" /></a>
    <a href="https://www.docker.com/"><img src="https://img.shields.io/badge/Docker-2496ED?style=flat-square&logo=docker&logoColor=white" alt="Docker" /></a>
    <a href="https://nginx.org/"><img src="https://img.shields.io/badge/Nginx-009639?style=flat-square&logo=nginx&logoColor=white" alt="Nginx" /></a>
    <a href="https://www.emqx.com/"><img src="https://img.shields.io/badge/EMQX_v5-00979D?style=flat-square&logo=mqtt&logoColor=white" alt="EMQX MQTT" /></a>
    <a href="https://www.postgresql.org/"><img src="https://img.shields.io/badge/PostgreSQL_16-4169E1?style=flat-square&logo=postgresql&logoColor=white" alt="PostgreSQL" /></a>
    <a href="https://www.mysql.com/"><img src="https://img.shields.io/badge/MySQL_8.4-4479A1?style=flat-square&logo=mysql&logoColor=white" alt="MySQL" /></a>
    <a href="https://www.mongodb.com/"><img src="https://img.shields.io/badge/MongoDB_7-47A248?style=flat-square&logo=mongodb&logoColor=white" alt="MongoDB" /></a>
    <a href="https://www.influxdata.com/"><img src="https://img.shields.io/badge/InfluxDB_2.7-22ADF6?style=flat-square&logo=influxdb&logoColor=white" alt="InfluxDB" /></a>
    <a href="https://www.cloudflare.com/"><img src="https://img.shields.io/badge/Cloudflare_Zero_Trust-F38020?style=flat-square&logo=cloudflare&logoColor=white" alt="Cloudflare" /></a>
  </p>
</div>

---

## Overview

The LBtech IoT Cloud Platform is an enterprise-grade, multi-tenant engineering platform engineered specifically for computer technical colleges, IoT laboratories, and educational institutions. 

It provides an all-in-one infrastructure encompassing automated student sandbox container provisioning, real-time message routing via EMQX MQTT Broker, multi-engine database support (Relational, TimeSeries, Document), an LLM proxy gateway with fine-grained rate limiting, and an ergonomic single-page workspace application.

### Key Capabilities

* **Automated Student Container Provisioning:** Dynamic lifecycle management of student Linux environments with persistent storage and automatic port-forwarding.
* **Unified Telemetry Broker:** Industrial-scale EMQX Broker v5 supporting MQTT 3.1.1, MQTT 5.0, and MQTT over WebSockets.
* **Polyglot Database Engine:** Pre-configured instances of MySQL 8.4, PostgreSQL 16, MongoDB 7, and InfluxDB 2.7 with per-student schema segregation.
* **AI Telemetry and Proxy Gateway:** Built-in LiteLLM proxy managing automated quota enforcement, token limits, and multi-model failover.
* **Path-based and Subdomain Web Previews:** Reverse proxy architecture routing direct student web applications through Nginx with zero downtime reloads.
* **Zero Downtime Operation:** Upstream failure retry policies (`proxy_next_upstream`) preventing 502/504 errors during rolling restarts.

---

## System Architecture

```mermaid
flowchart TD
    subgraph Clients ["Client Layer"]
        C1["IoT Microcontrollers (ESP32, ESP8266)"]
        C2["Web Browsers (Students & Instructors)"]
        C3["AI Agents & IDE Integrations (MCP / API)"]
    end

    subgraph Edge ["Edge & Reverse Proxy Layer"]
        E1["Nginx Ingress Proxy (Zero-Downtime Retries)"]
        E2["Cloudflare Tunnel & Zero Trust Auth"]
        E2 --> E1
    end

    subgraph Services ["Application & Platform Services"]
        S1["iot-portal: React 19 + Tailwind CSS"]
        S2["iot-backend: Node.js Express Core Engine"]
        S3["iot-litellm: Multi-tenant Model Router"]
        S4["iot-open-webui: Interactive Chat Interface"]
    end

    subgraph Messaging ["Telemetry & Messaging"]
        M1["iot-emqx: MQTT Broker v5 (TCP 1883 / WS 8083)"]
    end

    subgraph Storage ["Database Subsystems"]
        D1["iot-postgres: PostgreSQL 16 (System & LiteLLM)"]
        D2["iot-mysql: MySQL 8.4 (Relational Storage)"]
        D3["iot-mongodb: MongoDB 7 (Document Storage)"]
        D4["iot-influxdb: InfluxDB 2.7 (TimeSeries Telemetry)"]
    end

    subgraph Sandboxes ["Student Sandboxes (CT / Docker)"]
        B1["std-68319090001 (Node.js/Python Sandbox)"]
        B2["std-68319090002 (Web & Sensor Service)"]
        B3["std-n... (Isolated Network Environments)"]
    end

    C1 -->|"MQTT Protocol"| M1
    C2 -->|"HTTPS"| E2
    C3 -->|"REST / OpenAI API"| E2

    E1 --> S1
    E1 --> S2
    E1 --> S3
    E1 --> S4
    E1 --> M1

    S2 --> D1
    S2 --> D2
    S2 --> D3
    S2 --> D4
    S2 -->|"Docker Engine Socket"| Sandboxes
    S3 --> D1
```

---

## Data Ingestion & Provisioning Flow

```mermaid
sequenceDiagram
    autonumber
    participant Device as IoT Microcontroller
    participant EMQX as EMQX MQTT Broker
    participant Backend as Backend API Engine
    participant Influx as InfluxDB TimeSeries
    participant Portal as Student Portal Dashboard

    Device->>EMQX: Publish Telemetry (student/{studentId}/sensors)
    EMQX->>Backend: Webhook Event Ingestion
    Backend->>Influx: Write Point (org: lbtech, bucket: iot-telemetry)
    Backend-->>Portal: WebSocket Real-time Broadcast
    Portal->>Portal: Update Metric Graphs & Status Indicators
```

---

## Component Specifications

| Container Name | Base Image | Internal Port | External Port | Function |
| :--- | :--- | :--- | :--- | :--- |
| `iot-portal` | Custom (Nginx Alpine) | 80 | 3000 | Static SPA hosting, route resolution, web preview proxy |
| `iot-backend` | Custom (Node.js 22) | 5000, 2222 | 5000, 2222 | Account provisioning, sandbox lifecycle, database manager |
| `iot-emqx` | `emqx/emqx:5.8.0` | 1883, 8083, 18083 | 1883, 8083, 18083 | MQTT broker, WebSocket bridge, telemetry router |
| `iot-influxdb` | `influxdb:2.7` | 8086 | 8086 | TimeSeries metric storage for sensor telemetry |
| `iot-postgres` | `postgres:16-alpine` | 5432 | 5432 | Central relational storage and LiteLLM spend tables |
| `iot-mysql` | `mysql:8.4` | 3306 | 3306 | Multi-tenant relational database for student applications |
| `iot-mongodb` | `mongo:7` | 27017 | 27017 | Multi-tenant document database for student projects |
| `iot-litellm` | `ghcr.io/berriai/litellm` | 4000 | 4000 | Quota management, virtual key distribution, model routing |
| `iot-open-webui` | `ghcr.io/open-webui/open-webui` | 8080 | 8080 | Interactive web-based AI chat environment |

---

## Directory Structure

```
LBtech-IoT-Platform/
├── assets/
│   └── logo.svg                      # Official platform vector identity
├── docker-compose.yml                # Production multi-service orchestration
├── .env.example                      # Configuration environment template
├── litellm_config.yaml               # Model routing and fallback policies
├── iot-portal/                       # Frontend application workspace
│   ├── src/                          # React 19 TypeScript source code
│   ├── public/                       # Static branding and icon assets
│   ├── nginx.conf                    # Nginx reverse proxy configuration
│   └── Dockerfile                    # Multi-stage production container build
├── iot-backend/                      # Backend API engine
│   ├── routes/                       # Express route controllers
│   ├── services/                     # Docker and database provisioners
│   ├── database.js                   # Persistent data access layer
│   ├── server.js                     # Server entrypoint and WebSocket server
│   └── Dockerfile                    # Node.js production container build
└── README.md                         # Technical documentation
```

---

## Getting Started

### Prerequisites

Ensure the target host meets the following baseline requirements:

* Linux OS (Debian 12, Ubuntu 22.04+, or Proxmox VE LXC container)
* Docker Engine 24.0+ and Docker Compose v2.20+
* Network ports 80, 443, 1883, 3000, 3306, 5000, 5432, 8080, 8083, 8086, 27017 available

### Installation Steps

1. **Clone the repository:**
   ```bash
   git clone https://github.com/PichyyyNews/LBtech-IoT-Platform.git
   cd LBtech-IoT-Platform
   ```

2. **Configure environment parameters:**
   ```bash
   cp .env.example .env
   # Modify .env with custom passwords and host keys
   nano .env
   ```

3. **Deploy all containers:**
   ```bash
   docker compose up -d --build
   ```

4. **Verify container health:**
   ```bash
   docker compose ps
   ```

5. **Access platform endpoints:**
   * Student Web Portal: `http://localhost:3000`
   * Backend API Health: `http://localhost:5000/api/health`
   * EMQX Management Console: `http://localhost:18083`
   * InfluxDB Web Console: `http://localhost:8086`
   * LiteLLM Admin UI: `http://localhost:4000/ui`
   * Open WebUI Chat: `http://localhost:8080`

---

## Security & Access Control

* **Student Data Isolation:** Every student account is assigned a sandboxed Docker container (`std-<studentId>`) mounted to an isolated host path (`/opt/iot-workspaces/<studentId>`).
* **Database Access Separation:** MySQL, PostgreSQL, and MongoDB provisioning scripts automatically generate scoped users with grants limited strictly to their designated database schemas.
* **AI Rate Limiting:** Virtual keys issued via LiteLLM enforce an allocation of 100,000 monthly tokens, a 25,000 5-hour burst window, and a 15 requests-per-minute threshold per student.

---

## License

This project is maintained for Technical Computer education at Lopburi Technical College. All rights reserved.
