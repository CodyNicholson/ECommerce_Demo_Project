package com.harborpine.dil.model

import java.time.OffsetDateTime

// Sign-in accounts and roles (Database/04_users.sql). Roles are cumulative: each one has every
// permission of the roles below it. This enum is the single definition of who may do what.

enum class Permission(val key: String, val description: String) {
    SHOP_CHECKOUT("shop.checkout", "Place orders (also needs a customer profile)"),
    ACCOUNT_VIEW("account.view", "See their own profile, orders, loyalty and wishlist"),
    ANALYTICS_VIEW("analytics.view", "Open the shopping-analytics dashboard"),
    USERS_VIEW("users.view", "List users, their roles and role history"),
    USERS_MANAGE("users.manage", "Change users' roles"),
}

enum class UserRole(val description: String, val permissions: List<Permission>) {
    CUSTOMER("Shops and manages their own account", listOf(Permission.SHOP_CHECKOUT, Permission.ACCOUNT_VIEW)),
    EMPLOYEE("Store staff: customer permissions plus the analytics dashboard", CUSTOMER.permissions + Permission.ANALYTICS_VIEW),
    ADMIN("Everything, including user and role management", EMPLOYEE.permissions + Permission.USERS_VIEW + Permission.USERS_MANAGE),
    ;

    val permissionKeys: List<String> get() = permissions.map { it.key }
}

/** Row shape of shop.users; `role` is read as text. */
data class UserRow(
    val userId: Int,
    val email: String,
    val displayName: String,
    val role: String,
    val customerId: Int?,
    val employeeId: Int?,
    val isActive: Boolean,
    val createdAt: OffsetDateTime,
    val roleUpdatedAt: OffsetDateTime,
    val employeeRole: String?,
    val storeName: String?,
)

data class UserDto(
    val userId: Int,
    val email: String,
    val displayName: String,
    val role: UserRole,
    val permissions: List<String>,
    val customerId: Int?,
    val employeeId: Int?,
    /** Store job title for employees (STORE_MANAGER, CASHIER, …). */
    val employeeRole: String?,
    val storeName: String?,
    val isActive: Boolean,
    val createdAt: OffsetDateTime,
    val roleUpdatedAt: OffsetDateTime,
) {
    companion object {
        fun from(row: UserRow): UserDto {
            val role = UserRole.valueOf(row.role)
            return UserDto(
                row.userId, row.email, row.displayName, role, role.permissionKeys, row.customerId, row.employeeId,
                row.employeeRole, row.storeName, row.isActive, row.createdAt, row.roleUpdatedAt,
            )
        }
    }
}

data class RoleChangeDto(
    val changeId: Int,
    val oldRole: String,
    val newRole: String,
    val changedBy: String,
    val reason: String?,
    val changedAt: OffsetDateTime,
)

data class UserDetailDto(
    val user: UserDto,
    val roleHistory: List<RoleChangeDto>,
)

data class RoleDto(
    val role: UserRole,
    val description: String,
    val permissions: List<PermissionDto>,
    val userCount: Long,
)

data class PermissionDto(val key: String, val description: String)

data class ChangeRoleRequest(
    val role: UserRole,
    /** Who is making the change (an admin's email or name); recorded in the audit trail. */
    val changedBy: String,
    val reason: String? = null,
)

/** What the storefront needs to know about the signed-in account. */
data class SessionUserDto(
    val userId: Int,
    val email: String,
    val displayName: String,
    val role: UserRole,
    val permissions: List<String>,
    val customerId: Int?,
    val employeeId: Int?,
) {
    companion object {
        fun from(user: UserDto) = SessionUserDto(user.userId, user.email, user.displayName, user.role, user.permissions, user.customerId, user.employeeId)
    }
}
