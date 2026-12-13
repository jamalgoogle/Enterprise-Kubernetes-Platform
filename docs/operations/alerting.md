# Alerting

## How alerts reach an operations team

```mermaid
flowchart LR
  app[Pods / nodes / exporters] -->|/metrics| prom[Prometheus]
  prom -->|evaluates monitoring/prometheus/alert-rules.yaml| am[Alertmanager]
  am -->|group, deduplicate, inhibit| route{severity}
  route -->|critical, repeat 1h| crit[Slack #ops-critical]
  route -->|warning, repeat 4h| warn[Slack #ops-alerts]
  route -.extend.-> pd[PagerDuty / Opsgenie on-call]
  prom --> graf[Grafana dashboards]
```

1. Prometheus evaluates the rules every 30 s. A rule must be true for its `for:` duration before it fires (avoids flapping).
2. Alertmanager groups alerts by `alertname, namespace, service`, suppresses warnings while a critical alert with the same labels is firing, and routes by `severity`.
3. Receivers use a Slack webhook read from the Secret `alertmanager-slack` (mounted as a file). Set the real one with `SLACK_WEBHOOK_URL=... make monitoring-deploy ENV=prod`. Without it a placeholder is used and alerts are visible only in the Alertmanager UI.
4. For true on-call, add a PagerDuty/Opsgenie receiver in `monitoring/alertmanager/values.yaml` and route `critical` to it.
5. The `Watchdog` alert (always firing) goes to the `null` receiver; connect it to a dead-man's-switch service to detect a broken alerting pipeline.

## Rules and thresholds (`monitoring/prometheus/alert-rules.yaml`)

| Alert | Severity | Condition | For |
|---|---|---|---|
| PodCrashLooping | critical | container waiting in `CrashLoopBackOff` | 5m |
| HighCPUUsage | warning | CPU usage > 85% of the container *limit* | 10m |
| HighMemoryUsage | warning | working set > 90% of the memory limit | 10m |
| DeploymentUnavailable | critical | 0 available replicas | 2m |
| DeploymentDegraded | warning | available < desired | 10m |
| StatefulSetNotReady | critical | ready < desired | 5m |
| HighErrorRate | critical | > 5% of requests are 5xx (min traffic 0.05 rps) | 5m |
| HighLatencyP95 | warning | p95 latency > 1 s | 10m |
| NodeNotReady | critical | node Ready condition false | 2m |
| PersistentVolumeAlmostFull | warning | < 15% free | 10m |
| PersistentVolumeClaimPending | warning | PVC Pending | 10m |
| PostgresDown / RedisDown | critical / warning | exporter reports down | 2m |
| RabbitMQQueueBacklog | warning | > 100 ready messages | 10m |
| HPAMaxedOut | warning | current == max replicas | 15m |
| ApplicationTargetDown | warning | Prometheus cannot scrape a target | 5m |

Thresholds are realistic starting points. Review them after a week of real traffic and after every incident.

## Known gaps

- No business-level alert yet (e.g. orders stuck in `PENDING`); see incident 3 in the troubleshooting guide.
- Metrics for `PersistentVolumeAlmostFull` rely on kubelet volume stats, which the Kind local-path provisioner may not expose.
- The app's default `service` metric label collides with the scrape-time `service` label (Prometheus renames the former to `exported_service`); values are identical so dashboards are unaffected.
