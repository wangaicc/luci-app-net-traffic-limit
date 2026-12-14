include $(TOPDIR)/rules.mk

LUCI_TITLE:=LuCI app for network traffic time control
LUCI_DEPENDS:=+luci-base +nftables
LUCI_PKGARCH:=all

PKG_NAME:=luci-app-net-traffic-limit
PKG_VERSION:=1.0.2
PKG_RELEASE:=1

include $(TOPDIR)/feeds/luci/luci.mk

define Package/luci-app-net-traffic-limit/conffiles
/etc/config/net-traffic-limit
endef

$(eval $(call BuildPackage,luci-app-net-traffic-limit))