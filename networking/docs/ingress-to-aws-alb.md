# Mapping the ingress design to AWS (Load Balancer Controller + ALB)

On EKS the in-cluster NGINX controller is replaced by the **AWS Load Balancer Controller**, which turns `Ingress` objects into an **Application Load Balancer**.

| Local (ingress-nginx) | AWS |
|---|---|
| `ingressClassName: nginx` | `ingressClassName: alb` |
| NodePort + Kind port mapping | ALB in public subnets, targets = Pod IPs (`target-type: ip`) |
| cert-manager local CA | ACM certificate ARN annotation |
| `nginx.ingress.kubernetes.io/*` annotations | `alb.ingress.kubernetes.io/*` annotations |
| one controller Deployment | managed load balancer (multi-AZ by design) + controller in `kube-system` |

Example (apply in the AWS overlay instead of `networking/ingress/<env>`):

```yaml
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: shop-api
  namespace: ecommerce
  annotations:
    alb.ingress.kubernetes.io/scheme: internet-facing
    alb.ingress.kubernetes.io/target-type: ip
    alb.ingress.kubernetes.io/listen-ports: '[{"HTTP":80},{"HTTPS":443}]'
    alb.ingress.kubernetes.io/ssl-redirect: "443"
    alb.ingress.kubernetes.io/certificate-arn: <output acm_certificate_arn>
    alb.ingress.kubernetes.io/healthcheck-path: /healthz
    alb.ingress.kubernetes.io/group.name: ecommerce      # one ALB shared by the frontend and API Ingresses
spec:
  ingressClassName: alb
  rules:
    - host: api.example.com
      http:
        paths:
          - path: /
            pathType: Prefix
            backend:
              service: {name: api-gateway, port: {number: 3000}}
```

Notes:

- The controller needs the subnet tags `kubernetes.io/role/elb` and `kubernetes.io/role/internal-elb`; `modules/network` sets them.
- Its IAM permissions come from IRSA (`modules/eks` -> `lb_controller_irsa`), not node roles.
- NetworkPolicy changes: the traffic now arrives from the VPC (ALB), not from the `ingress-nginx` namespace; allow the ALB's source (VPC CIDR / security-group based rules with the VPC CNI network policy feature) in `allow-frontend` / `allow-api-gateway`.
- Add AWS WAF (`alb.ingress.kubernetes.io/wafv2-acl-arn`) for managed rule sets and rate limiting at the edge.
