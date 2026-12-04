FROM httpd:2.4-alpine

RUN apk add --no-cache openssl

COPY peerjs.conf /usr/local/apache2/conf/extra/peerjs.conf
COPY entrypoint.sh /usr/local/bin/sa-entrypoint.sh

RUN chmod +x /usr/local/bin/sa-entrypoint.sh && \
    echo "Include conf/extra/peerjs.conf" >> /usr/local/apache2/conf/httpd.conf

EXPOSE 8443

ENTRYPOINT ["/usr/local/bin/sa-entrypoint.sh"]
