# Public reverse proxy in front of the Next.js storefront (see nginx.conf).
# Unprivileged nginx runs as uid 101, not root. It can still listen on 80 because Docker lets
# containers bind low ports (net.ipv4.ip_unprivileged_port_start=0).
FROM nginxinc/nginx-unprivileged:1.31-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY proxy-common.conf security-headers.conf /etc/nginx/snippets/
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
