package com.harborpine.dil.controller

import com.harborpine.dil.data.UserRepository
import com.harborpine.dil.model.ChangeRoleRequest
import com.harborpine.dil.model.PagedResult
import com.harborpine.dil.model.RoleDto
import com.harborpine.dil.model.UserDetailDto
import com.harborpine.dil.model.UserDto
import com.harborpine.dil.model.UserRole
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.tags.Tag
import org.springframework.http.MediaType
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController

/**
 * User administration: who has an account, which role and permissions they have, and role changes.
 * Internal only, like the rest of the DIL: the storefront never calls these routes and they are
 * not reachable from the public deployment. Use them from Swagger UI (/swagger-ui.html).
 */
@RestController
@RequestMapping(ApiRoutes.ADMIN_V1, produces = [MediaType.APPLICATION_JSON_VALUE])
@Tag(name = "Users (admin)")
class UsersController(private val users: UserRepository) {

    @Operation(summary = "List users, filtered by role and/or a search on email or name. Admins first.")
    @GetMapping("/users")
    fun listUsers(
        @RequestParam(required = false) role: UserRole?,
        @RequestParam(required = false) search: String?,
        @RequestParam(defaultValue = "1") page: Int,
        @RequestParam(defaultValue = "25") pageSize: Int,
    ): PagedResult<UserDto> = users.listUsers(role, search, page.coerceAtLeast(1), pageSize.coerceIn(1, 200))

    @Operation(summary = "One user with their permissions and role-change history")
    @GetMapping("/users/{userId:\\d+}")
    fun getUser(@PathVariable userId: Int): UserDetailDto = users.getUserDetail(userId)

    @Operation(summary = "Roles, the permissions each grants, and how many active users hold it")
    @GetMapping("/roles")
    fun roles(): List<RoleDto> = users.roles()

    @Operation(
        summary = "Elevate or lower a user's role (CUSTOMER, EMPLOYEE, ADMIN)",
        description = "Recorded in the user's role history with `changedBy` and `reason`. Setting the role a user already has " +
            "changes nothing. The last active admin cannot be demoted (409).",
    )
    @PutMapping("/users/{userId:\\d+}/role", consumes = [MediaType.APPLICATION_JSON_VALUE])
    fun changeRole(@PathVariable userId: Int, @RequestBody request: ChangeRoleRequest): UserDetailDto = users.changeRole(userId, request)
}
